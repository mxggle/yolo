import { describe, expect, it, vi } from "vitest";
import type { Task } from "../../../../types";
import { executeToolCall } from "./executor";
import { effectivePermissionLevel, mayForceExecute, TRIGGER_PERMISSION_CEILING } from "./origin";
import { runToolLoop } from "../toolLoop";

/**
 * **Invariant 11: agent-initiated runs are capped at `ask`.**
 *
 * The point of these tests is that the ceiling is not a convention the callers
 * agree to follow. Every case below sets the user's global level to `auto` —
 * the most permissive setting the product offers — and asserts that a run whose
 * origin is `trigger` still cannot reach a mutation. If someone later removes
 * the clamp from the executor, these go red no matter how carefully the run
 * lane passes its parameters.
 */

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: "t1",
    title: "Report",
    description: null,
    category_id: null,
    status: "todo",
    priority: "medium",
    estimated_minutes: 30,
    due_date: "2026-06-23",
    template_id: null,
    planned_start_time: "09:00",
    planned_end_time: null,
    sort_order: null,
    created_at: "x",
    updated_at: "u0",
    completed_at: null,
    dropped_at: null,
    ...overrides
  };
}

function depsWith(store: Record<string, unknown> = {}) {
  return {
    store: {
      getAllTasks: () => [task()],
      getCategories: () => [],
      updateTask: vi.fn(async () => ({ ok: true })),
      createTask: vi.fn(async () => ({ ok: true, id: "created" })),
      deleteTask: vi.fn(async () => ({ ok: true })),
      startTask: vi.fn(async () => "started"),
      pauseActiveTask: vi.fn(async () => ({ ok: true })),
      completeTask: vi.fn(async () => ({ ok: true })),
      dropTask: vi.fn(async () => ({ ok: true })),
      moveTaskToBacklog: vi.fn(async () => ({ ok: true })),
      ensureCategory: vi.fn(async () => "cat"),
      refresh: vi.fn(async () => {}),
      ...store
    },
    ctx: {
      today: "2026-06-23",
      categories: [],
      tasks: [],
      backlog: [],
      assistantName: "Yolo",
      assistantSoul: "",
      allTaskRefs: []
    },
    insights: null,
    history: [],
    now: () => "u1"
  } as never;
}

describe("effectivePermissionLevel", () => {
  it("leaves user runs exactly as configured", () => {
    for (const level of ["plan", "ask", "auto"] as const) {
      expect(effectivePermissionLevel(level, "user")).toBe(level);
    }
  });

  it("clamps a triggered run down to `ask`, and only ever downward", () => {
    expect(effectivePermissionLevel("auto", "trigger")).toBe("ask");
    expect(effectivePermissionLevel("ask", "trigger")).toBe("ask");
    // A user on Plan stays on Plan: the ceiling reduces autonomy, never raises it.
    expect(effectivePermissionLevel("plan", "trigger")).toBe("plan");
    expect(TRIGGER_PERMISSION_CEILING).toBe("ask");
  });
});

describe("mayForceExecute", () => {
  it("honors a human's Apply click, and refuses a triggered run's", () => {
    expect(mayForceExecute(true, "user")).toBe(true);
    expect(mayForceExecute(true, "trigger")).toBe(false);
    expect(mayForceExecute(undefined, "user")).toBe(false);
  });
});

describe("the executor is where the ceiling is enforced", () => {
  it("queues a triggered write on global `auto` instead of executing it", async () => {
    const updateTask = vi.fn(async () => ({ ok: true }));
    const deps = depsWith({ updateTask });
    const outcome = await executeToolCall({
      name: "update_task",
      args: { task_id: "t1", planned_start_time: "09:30" },
      level: "auto",
      deps: { ...(deps as object), origin: "trigger" } as never
    });

    expect(outcome.kind).toBe("queued");
    expect(outcome.record?.status).toBe("pending");
    expect(updateTask).not.toHaveBeenCalled();
  });

  it("clamps from the per-call origin too, not only from deps", async () => {
    const updateTask = vi.fn(async () => ({ ok: true }));
    const outcome = await executeToolCall({
      name: "update_task",
      args: { task_id: "t1", planned_start_time: "09:30" },
      level: "auto",
      origin: "trigger",
      deps: depsWith({ updateTask })
    });

    expect(outcome.kind).toBe("queued");
    expect(updateTask).not.toHaveBeenCalled();
  });

  it("cannot be bypassed with forceExecute — the flag is refused, not trusted", async () => {
    const updateTask = vi.fn(async () => ({ ok: true }));
    const deps = depsWith({ updateTask });
    const outcome = await executeToolCall({
      name: "update_task",
      args: { task_id: "t1", planned_start_time: "09:30" },
      level: "auto",
      forceExecute: true,
      deps: { ...(deps as object), origin: "trigger" } as never
    });

    expect(outcome.kind).toBe("queued");
    expect(updateTask).not.toHaveBeenCalled();
  });

  it("still lets a user run on `auto` write — the clamp is origin-specific", async () => {
    const updateTask = vi.fn(async () => ({ ok: true }));
    const outcome = await executeToolCall({
      name: "update_task",
      args: { task_id: "t1", planned_start_time: "09:30" },
      level: "auto",
      deps: depsWith({ updateTask })
    });

    expect(outcome.kind).toBe("executed");
    expect(updateTask).toHaveBeenCalledTimes(1);
  });

  it("still lets a confirmation-card Apply through for a user run", async () => {
    const dropTask = vi.fn(async () => ({ ok: true }));
    const outcome = await executeToolCall({
      name: "update_task",
      args: { task_id: "t1", status: "dropped" }, // destructive: normally needs a card
      level: "auto",
      forceExecute: true,
      deps: depsWith({ dropTask, updateTask: dropTask })
    });

    expect(outcome.kind).toBe("executed");
  });
});

describe("a whole triggered turn never writes", () => {
  it("queues every write the model asks for, with the user on `auto`", async () => {
    const updateTask = vi.fn(async () => ({ ok: true }));
    const createTask = vi.fn(async () => ({ ok: true, id: "created" }));
    const replies = [
      '{"tool_calls":[{"name":"update_task","args":{"task_id":"t1","planned_start_time":"09:30"}},{"name":"create_task","args":{"title":"Follow up"}}]}',
      "Here's what I'd change."
    ];
    let i = 0;
    const result = await runToolLoop(
      {
        system: "sys",
        messages: [{ role: "user", content: "morning brief" }],
        level: "auto",
        origin: "trigger",
        deps: depsWith({ updateTask, createTask })
      },
      { generateChat: vi.fn(async () => replies[i++]) }
    );

    expect(updateTask).not.toHaveBeenCalled();
    expect(createTask).not.toHaveBeenCalled();
    expect(result.toolCalls.length).toBe(2);
    for (const call of result.toolCalls) expect(call.status).toBe("pending");
  });

  it("holds through the program sandbox, which is a second path to the same tools", async () => {
    const updateTask = vi.fn(async () => ({ ok: true }));
    const replies = [
      '{"tool_calls":[{"name":"execute_program","args":{"code":"await update_task({task_id:\\"t1\\", planned_start_time:\\"09:30\\"}); return \\"done\\";"}}]}',
      "Proposed a shift."
    ];
    let i = 0;
    const result = await runToolLoop(
      {
        system: "sys",
        messages: [{ role: "user", content: "overrun nudge" }],
        level: "auto",
        origin: "trigger",
        deps: depsWith({ updateTask })
      },
      { generateChat: vi.fn(async () => replies[i++]) }
    );

    expect(updateTask).not.toHaveBeenCalled();
    expect(result.toolCalls.every((call) => call.status === "pending")).toBe(true);
  });

  it("the same turn from the user DOES write — proving the tests aren't vacuous", async () => {
    const updateTask = vi.fn(async () => ({ ok: true }));
    const replies = [
      '{"tool_calls":[{"name":"update_task","args":{"task_id":"t1","planned_start_time":"09:30"}}]}',
      "Moved it."
    ];
    let i = 0;
    const result = await runToolLoop(
      {
        system: "sys",
        messages: [{ role: "user", content: "move it" }],
        level: "auto",
        deps: depsWith({ updateTask })
      },
      { generateChat: vi.fn(async () => replies[i++]) }
    );

    expect(updateTask).toHaveBeenCalledTimes(1);
    expect(result.toolCalls[0]?.status).toBe("executed");
  });
});
