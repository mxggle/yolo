import { describe, expect, it, vi } from "vitest";
import { updateTaskTool } from "./updateTask";
import type { Task } from "../../../../types";
import type { AgentToolDeps } from "./types";

function task(p: Partial<Task> & { id: string }): Task {
  return {
    title: "Report",
    description: null,
    category_id: null,
    status: "todo",
    priority: "medium",
    estimated_minutes: null,
    due_date: null,
    template_id: null,
    planned_start_time: null,
    planned_end_time: null,
    sort_order: null,
    created_at: "x",
    updated_at: "u0",
    completed_at: null,
    dropped_at: null,
    ...p
  };
}

function deps(
  tasks: Task[],
  overrides: Partial<Record<"updateTask" | "startTask" | "pauseActiveTask" | "completeTask" | "dropTask" | "getTaskDurationSeconds", ReturnType<typeof vi.fn>>> = {}
): AgentToolDeps {
  return {
    store: {
      getAllTasks: () => tasks,
      getCategories: () => [{ id: "c1", name: "Dev" }],
      getTaskDurationSeconds: overrides.getTaskDurationSeconds ?? vi.fn(async () => 0),
      createTask: vi.fn(),
      updateTask: overrides.updateTask ?? vi.fn(async () => ({ ok: true })),
      deleteTask: vi.fn(),
      startTask: overrides.startTask ?? vi.fn(async () => "started"),
      pauseActiveTask: overrides.pauseActiveTask ?? vi.fn(async () => ({ ok: true })),
      completeTask: overrides.completeTask ?? vi.fn(async () => ({ ok: true })),
      dropTask: overrides.dropTask ?? vi.fn(async () => ({ ok: true })),
      moveTaskToBacklog: vi.fn(),
      ensureCategory: vi.fn(async () => "c2"),
      refresh: vi.fn()
    } as never,
    ctx: { today: "2026-06-23" } as never,
    insights: null,
    history: [],
    now: () => "t1"
  };
}

describe("update_task tool", () => {
  it("sets planned_start_time and returns a restore_task undo with the prior value", async () => {
    const t = task({ id: "t1", planned_start_time: "09:00", updated_at: "u0" });
    const update = vi.fn(async () => ({ ok: true }));
    const res = await updateTaskTool.execute({ task_id: "t1", planned_start_time: "09:30" }, deps([t], { updateTask: update }));
    expect(res.ok).toBe(true);
    expect(update).toHaveBeenCalledWith("t1", expect.objectContaining({ planned_start_time: "09:30" }));
    if (res.ok) {
      expect(res.undo).toEqual({
        kind: "restore_task",
        taskId: "t1",
        before: expect.objectContaining({ planned_start_time: "09:00" })
      });
    }
  });

  it("rejects an unknown task id", async () => {
    const res = await updateTaskTool.execute({ task_id: "ghost", title: "X" }, deps([]));
    expect(res.ok).toBe(false);
  });

  it("rejects a bad time format", async () => {
    const res = await updateTaskTool.execute({ task_id: "t1", planned_start_time: "9am" }, deps([task({ id: "t1" })]));
    expect(res.ok).toBe(false);
  });

  it("raises an estimate to the recorded duration instead of producing an invalid write", async () => {
    const t = task({ id: "t1", estimated_minutes: 60 });
    const update = vi.fn(async () => ({ ok: true }));
    const getDuration = vi.fn(async () => 48 * 60 + 1);
    const res = await updateTaskTool.execute(
      { task_id: "t1", estimated_minutes: 30 },
      deps([t], { updateTask: update, getTaskDurationSeconds: getDuration })
    );

    expect(res.ok).toBe(true);
    expect(update).toHaveBeenCalledWith("t1", { estimated_minutes: 49 });
    if (res.ok) expect(res.summary).toContain("at least 49m already spent");
  });

  it("rejects mixed field and lifecycle changes so they cannot partially apply (AI-TOOL-09)", async () => {
    const t = task({
      id: "t1",
      title: "Old",
      description: "old desc",
      category_id: "c1",
      priority: "low",
      estimated_minutes: 30,
      due_date: "2026-06-23",
      planned_start_time: "09:00",
      planned_end_time: "10:00",
      status: "todo",
      updated_at: "u0"
    });
    const update = vi.fn(async (_id: string, _input: Record<string, unknown>) => ({ ok: true }));
    const startTask = vi.fn(async () => "started" as const);
    const res = await updateTaskTool.execute(
      {
        task_id: "t1",
        title: "New",
        description: "new desc",
        category: "Dev",
        priority: "high",
        estimated_minutes: 60,
        due_date: "2026-06-24",
        planned_start_time: "10:00",
        planned_end_time: "11:00",
        status: "doing"
      },
      deps([t], { updateTask: update, startTask })
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain("separate call");
    expect(update).not.toHaveBeenCalled();
    expect(startTask).not.toHaveBeenCalled();
  });

  it("routes status→done through complete_task, not a raw status write", async () => {
    const t = task({ id: "t1", status: "doing" });
    const update = vi.fn(async () => ({ ok: true }));
    const completeTask = vi.fn(async () => ({ ok: true }));
    const res = await updateTaskTool.execute({ task_id: "t1", status: "done" }, deps([t], { updateTask: update, completeTask }));
    expect(res.ok).toBe(true);
    expect(completeTask).toHaveBeenCalledWith("t1");
    expect(update).not.toHaveBeenCalled();
  });

  it("routes status→dropped through drop_task and flags the call destructive", async () => {
    const t = task({ id: "t1", status: "todo" });
    const dropTask = vi.fn(async () => ({ ok: true }));
    const res = await updateTaskTool.execute({ task_id: "t1", status: "dropped" }, deps([t], { dropTask }));
    expect(res.ok).toBe(true);
    expect(dropTask).toHaveBeenCalledWith("t1");
    // The gate (auto mode) keys off destructiveFor — dropping must require confirmation.
    expect(updateTaskTool.destructiveFor?.({ task_id: "t1", status: "dropped" })).toBe(true);
    expect(updateTaskTool.destructiveFor?.({ task_id: "t1", status: "done" })).toBe(false);
    expect(updateTaskTool.destructiveFor?.({ task_id: "t1", planned_start_time: "09:00" })).toBe(false);
  });

  it("clears completed_at/dropped_at when reopening a done task to todo", async () => {
    const t = task({ id: "t1", status: "done", completed_at: "2026-06-20T00:00:00.000Z" });
    const update = vi.fn(async () => ({ ok: true }));
    const res = await updateTaskTool.execute({ task_id: "t1", status: "todo" }, deps([t], { updateTask: update }));
    expect(res.ok).toBe(true);
    expect(update).toHaveBeenCalledWith("t1", expect.objectContaining({ status: "todo", completed_at: null, dropped_at: null }));
    if (res.ok) expect(res.undo).toBeUndefined();
  });
});
