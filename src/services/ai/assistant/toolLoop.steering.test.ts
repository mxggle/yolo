import { describe, expect, it, vi } from "vitest";
import type { Task } from "../../../types";
import { runToolLoop } from "./toolLoop";

/**
 * Mid-run steering (W8). Two properties are being pinned down:
 *
 * 1. **The steer changes what happens next** — the model sees it, and later
 *    steps differ — while everything the first steps did survives untouched.
 * 2. **It can never land mid-write.** The queue is consulted exactly once per
 *    loop iteration, in the preamble; the ordering assertions below fail if the
 *    check ever migrates into the read or write phase.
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
      getAllTasks: () => [task(), task({ id: "t2", title: "Email" }), task({ id: "t3", title: "Review" })],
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

const writeCall = (taskId: string, time: string) =>
  `{"tool_calls":[{"name":"update_task","args":{"task_id":"${taskId}","planned_start_time":"${time}"}}]}`;

describe("step-boundary steering", () => {
  it("interrupting at step 3 changes later steps while the first three survive", async () => {
    const applied: string[] = [];
    const updateTask = vi.fn(async (id: string) => {
      applied.push(id);
      return { ok: true };
    });

    // The model reschedules t1, t2, t3 — then, once steered, stops instead of
    // touching the fourth.
    const scripted = [writeCall("t1", "09:30"), writeCall("t2", "10:00"), writeCall("t3", "10:30")];
    const seenByModel: string[] = [];
    let step = 0;
    const generateChat = vi.fn(async (_settings: unknown, input: { messages: { content: string }[] }) => {
      const last = input.messages[input.messages.length - 1]?.content ?? "";
      seenByModel.push(last);
      if (last.includes("actually stop there")) return "Stopped where you asked.";
      const reply = scripted[step] ?? "All done.";
      step += 1;
      return reply;
    });

    const result = await runToolLoop(
      {
        system: "sys",
        messages: [{ role: "user", content: "shift my morning" }],
        level: "auto",
        deps: depsWith({ updateTask }),
        // Queue a steer that the loop should pick up at the boundary before
        // step 3 (0-indexed), i.e. after three writes have landed.
        onCheckInterrupt: () => (step === 3 ? "actually stop there" : null)
      },
      { generateChat }
    );

    // The first three writes happened and stayed happened — no fake rollback.
    expect(applied).toEqual(["t1", "t2", "t3"]);
    expect(result.toolCalls.map((call) => call.status)).toEqual(["executed", "executed", "executed"]);

    // The steer reached the model and redirected the run.
    expect(result.steered).toEqual([{ step: 3, text: "actually stop there" }]);
    expect(seenByModel.some((content) => content.includes("actually stop there"))).toBe(true);
    expect(result.reply).toContain("Stopped where you asked");
    expect(updateTask).toHaveBeenCalledTimes(3);
  });

  it("never injects mid-write: the queue is read once per step, before any tool runs", async () => {
    const order: string[] = [];
    const updateTask = vi.fn(async (id: string) => {
      order.push(`write:${id}`);
      return { ok: true };
    });

    // Two writes in ONE step: if the check ever moved inside the write phase,
    // a "check" would appear between these two entries.
    const replies = [
      '{"tool_calls":[{"name":"update_task","args":{"task_id":"t1","planned_start_time":"09:30"}},{"name":"update_task","args":{"task_id":"t2","planned_start_time":"10:00"}}]}',
      "Done."
    ];
    let i = 0;

    await runToolLoop(
      {
        system: "sys",
        messages: [{ role: "user", content: "shift both" }],
        level: "auto",
        deps: depsWith({ updateTask }),
        onCheckInterrupt: () => {
          order.push("check");
          return null;
        }
      },
      { generateChat: vi.fn(async () => replies[i++]) }
    );

    expect(order).toEqual(["check", "write:t1", "write:t2", "check"]);
    const firstWrite = order.indexOf("write:t1");
    const lastWrite = order.lastIndexOf("write:t2");
    expect(order.slice(firstWrite, lastWrite).includes("check")).toBe(false);
  });

  it("an unsteered turn is unchanged, and reports no steers", async () => {
    const replies = [writeCall("t1", "09:30"), "Moved it."];
    let i = 0;
    const result = await runToolLoop(
      {
        system: "sys",
        messages: [{ role: "user", content: "move it" }],
        level: "auto",
        deps: depsWith()
      },
      { generateChat: vi.fn(async () => replies[i++]) }
    );
    expect(result.steered).toEqual([]);
    expect(result.reply).toBe("Moved it.");
  });

  it("ignores empty queues and a throwing callback rather than sinking the turn", async () => {
    const replies = [writeCall("t1", "09:30"), "Moved it."];
    let i = 0;
    const result = await runToolLoop(
      {
        system: "sys",
        messages: [{ role: "user", content: "move it" }],
        level: "auto",
        deps: depsWith(),
        onCheckInterrupt: () => {
          throw new Error("UI blew up");
        }
      },
      { generateChat: vi.fn(async () => replies[i++]) }
    );
    expect(result.steered).toEqual([]);
    expect(result.reply).toBe("Moved it.");
  });

  it("never produces two consecutive user turns — Anthropic and Gemini reject them", async () => {
    // Regression guard: a steer injected as its own turn lands right after the
    // tool-result user turn, and the provider mappers are a straight per-turn
    // map. Two user messages in a row would 400 the run being steered.
    const sequences: string[][] = [];
    let step = 0;
    const generateChat = vi.fn(async (_s: unknown, input: { messages: { role: string }[] }) => {
      sequences.push(input.messages.map((turn) => turn.role));
      step += 1;
      return step >= 3 ? "Done." : writeCall("t1", `0${8 + step}:00`);
    });

    await runToolLoop(
      {
        system: "sys",
        messages: [{ role: "user", content: "go" }],
        level: "auto",
        deps: depsWith(),
        onCheckInterrupt: () => "steer me"
      },
      { generateChat }
    );

    for (const roles of sequences) {
      for (let i = 1; i < roles.length; i++) {
        expect(`${roles[i - 1]}->${roles[i]}`).not.toBe("user->user");
      }
    }
  });

  it("folds several steers in, in the order they were queued", async () => {
    const queue = ["first steer", "second steer"];
    const seen: string[] = [];
    let step = 0;
    const generateChat = vi.fn(async (_s: unknown, input: { messages: { content: string }[] }) => {
      seen.push(input.messages[input.messages.length - 1]?.content ?? "");
      step += 1;
      return step >= 3 ? "Done." : writeCall("t1", `0${8 + step}:00`);
    });

    const result = await runToolLoop(
      {
        system: "sys",
        messages: [{ role: "user", content: "go" }],
        level: "auto",
        deps: depsWith(),
        onCheckInterrupt: () => queue.shift() ?? null
      },
      { generateChat }
    );

    expect(result.steered.map((entry) => entry.text)).toEqual(["first steer", "second steer"]);
    expect(seen[0]).toContain("first steer");
  });
});
