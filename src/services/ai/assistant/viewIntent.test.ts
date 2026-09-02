import { describe, expect, it } from "vitest";
import { viewIntentFor } from "./viewIntent";
import type { ToolCallRecord } from "./agentTools/types";
import type { AssistantContext, ContextTask } from "./types";

const TODAY = "2026-08-20";
const TOMORROW = "2026-08-21";

function contextTask(overrides: Partial<ContextTask> & { id: string }): ContextTask {
  return {
    title: "A task",
    status: "todo",
    priority: "medium",
    estimatedMinutes: 30,
    categoryId: null,
    plannedStartTime: null,
    plannedEndTime: null,
    ...overrides
  };
}

const todayTask = contextTask({ id: "task_aaaaaaaa-1111-1111-1111-111111111111", title: "Write spec" });
const backlogTask = contextTask({
  id: "task_bbbbbbbb-2222-2222-2222-222222222222",
  title: "Read paper",
  dueDate: null
});

function ctx(overrides: Partial<AssistantContext> = {}): AssistantContext {
  return {
    today: TODAY,
    categories: [],
    tasks: [todayTask],
    backlog: [backlogTask],
    assistantName: "Yolo",
    assistantSoul: "",
    allTaskRefs: [
      { id: todayTask.id, title: todayTask.title },
      { id: backlogTask.id, title: backlogTask.title }
    ],
    ...overrides
  };
}

let seq = 0;
function call(overrides: Partial<ToolCallRecord> & { name: string }): ToolCallRecord {
  const write = new Set([
    "create_task",
    "update_task",
    "start_task",
    "pause_task",
    "complete_task",
    "drop_task",
    "move_to_backlog",
    "revert_changes"
  ]);
  return {
    id: `call-${++seq}`,
    args: {},
    category: write.has(overrides.name) ? "write" : "read",
    destructive: false,
    summary: overrides.name,
    status: "executed",
    ...overrides
  };
}

describe("viewIntentFor — null is a first-class outcome", () => {
  it("returns null for no calls at all", () => {
    expect(viewIntentFor([], ctx())).toBeNull();
  });

  it("returns null for reads that carry no destination", () => {
    const calls = [
      call({ name: "list_tasks" }),
      call({ name: "search_tasks" }),
      call({ name: "list_categories" }),
      call({ name: "find_free_slots" }),
      call({ name: "get_task" })
    ];
    expect(viewIntentFor(calls, ctx())).toBeNull();
  });

  it("returns null when the only write failed", () => {
    const calls = [call({ name: "move_to_backlog", status: "failed", args: { task_id: todayTask.id } })];
    expect(viewIntentFor(calls, ctx())).toBeNull();
  });

  it("returns null when the only write was reverted or dismissed", () => {
    expect(viewIntentFor([call({ name: "start_task", status: "reverted" })], ctx())).toBeNull();
    expect(viewIntentFor([call({ name: "start_task", status: "dismissed" })], ctx())).toBeNull();
  });

  it("returns null for an unmapped write like revert_changes", () => {
    expect(viewIntentFor([call({ name: "revert_changes" })], ctx())).toBeNull();
  });

  it("returns null when an edit names no day and the task is nowhere we can see", () => {
    const calls = [call({ name: "update_task", args: { task_id: "task_cccccccc", title: "New title" } })];
    expect(viewIntentFor(calls, ctx())).toBeNull();
  });
});

describe("viewIntentFor — write rules", () => {
  it("update_task with a due_date other than today lands on Plan at that date", () => {
    const intent = viewIntentFor(
      [call({ name: "update_task", args: { task_id: todayTask.id, due_date: TOMORROW } })],
      ctx()
    );
    expect(intent).toEqual({
      route: "plan",
      date: TOMORROW,
      highlight: [todayTask.id],
      reason: `moved 1 task to ${TOMORROW}`
    });
  });

  it('resolves relative day references the same way the tools do ("tomorrow")', () => {
    const intent = viewIntentFor(
      [call({ name: "update_task", args: { task_id: todayTask.id, due_date: "tomorrow" } })],
      ctx()
    );
    expect(intent?.route).toBe("plan");
    expect(intent?.date).toBe(TOMORROW);
  });

  it("update_task with due_date today stays on Today", () => {
    const intent = viewIntentFor(
      [call({ name: "update_task", args: { task_id: todayTask.id, due_date: "today" } })],
      ctx()
    );
    expect(intent?.route).toBe("today");
    expect(intent?.date).toBeUndefined();
  });

  it("update_task clearing the due_date lands on Backlog", () => {
    const intent = viewIntentFor(
      [call({ name: "update_task", args: { task_id: todayTask.id, due_date: null } })],
      ctx()
    );
    expect(intent?.route).toBe("backlog");
    expect(intent?.reason).toBe("moved 1 task to the backlog");
  });

  it("move_to_backlog lands on Backlog", () => {
    const intent = viewIntentFor(
      [call({ name: "move_to_backlog", args: { task_id: todayTask.id } })],
      ctx()
    );
    expect(intent).toEqual({
      route: "backlog",
      highlight: [todayTask.id],
      reason: "moved 1 task to the backlog"
    });
  });

  it.each([
    ["start_task", "started 1 task"],
    ["pause_task", "paused 1 task"],
    ["complete_task", "completed 1 task"],
    ["drop_task", "dropped 1 task"]
  ])("lifecycle call %s lands on Today", (name, reason) => {
    const intent = viewIntentFor([call({ name, args: { task_id: todayTask.id } })], ctx());
    expect(intent?.route).toBe("today");
    expect(intent?.reason).toBe(reason);
  });

  it("create_task without a day lands on Today", () => {
    const intent = viewIntentFor([call({ name: "create_task", args: { title: "New" } })], ctx());
    expect(intent?.route).toBe("today");
    expect(intent?.reason).toBe("added 1 task to today");
  });

  it("an edit that names no day follows the task to the backlog it already sits in", () => {
    const intent = viewIntentFor(
      [call({ name: "update_task", args: { task_id: backlogTask.id, estimated_minutes: 45 } })],
      ctx()
    );
    expect(intent?.route).toBe("backlog");
    expect(intent?.highlight).toEqual([backlogTask.id]);
  });
});

describe("viewIntentFor — read rules", () => {
  it("get_calibration lands on My Day", () => {
    const intent = viewIntentFor([call({ name: "get_calibration" })], ctx());
    expect(intent).toEqual({
      route: "my-day",
      highlight: [],
      reason: "reviewed how the day went"
    });
  });

  it("daily_summary lands on My Day", () => {
    expect(viewIntentFor([call({ name: "daily_summary" })], ctx())?.route).toBe("my-day");
  });

  it("recall lands on History", () => {
    const intent = viewIntentFor([call({ name: "recall" })], ctx());
    expect(intent).toEqual({
      route: "history",
      highlight: [],
      reason: "looked back through your history"
    });
  });

  it("the last mapped read wins among reads", () => {
    const intent = viewIntentFor(
      [call({ name: "recall" }), call({ name: "list_tasks" }), call({ name: "daily_summary" })],
      ctx()
    );
    expect(intent?.route).toBe("my-day");
  });
});

describe("viewIntentFor — precedence", () => {
  it("writes outrank reads regardless of order", () => {
    const calls = [
      call({ name: "move_to_backlog", args: { task_id: todayTask.id } }),
      call({ name: "get_calibration" }),
      call({ name: "recall" })
    ];
    expect(viewIntentFor(calls, ctx())?.route).toBe("backlog");
  });

  it("the last write wins", () => {
    const calls = [
      call({ name: "move_to_backlog", args: { task_id: backlogTask.id } }),
      call({ name: "update_task", args: { task_id: todayTask.id, due_date: TOMORROW } })
    ];
    const intent = viewIntentFor(calls, ctx());
    expect(intent?.route).toBe("plan");
    expect(intent?.date).toBe(TOMORROW);
    expect(intent?.highlight).toEqual([todayTask.id]);
  });

  it("the reverse order gives the other answer — ordering, not tool ranking, decides", () => {
    const calls = [
      call({ name: "update_task", args: { task_id: todayTask.id, due_date: TOMORROW } }),
      call({ name: "move_to_backlog", args: { task_id: backlogTask.id } })
    ];
    const intent = viewIntentFor(calls, ctx());
    expect(intent?.route).toBe("backlog");
    expect(intent?.highlight).toEqual([backlogTask.id]);
  });

  it("a failed later write does not displace the earlier successful one", () => {
    const calls = [
      call({ name: "move_to_backlog", args: { task_id: todayTask.id } }),
      call({ name: "update_task", status: "failed", args: { task_id: todayTask.id, due_date: TOMORROW } })
    ];
    expect(viewIntentFor(calls, ctx())?.route).toBe("backlog");
  });
});

describe("viewIntentFor — highlights", () => {
  it("collects every write that agrees with the winning destination", () => {
    const other = contextTask({ id: "task_dddddddd-4444-4444-4444-444444444444", title: "Third" });
    const context = ctx({
      tasks: [todayTask, other],
      allTaskRefs: [
        { id: todayTask.id, title: todayTask.title },
        { id: backlogTask.id, title: backlogTask.title },
        { id: other.id, title: other.title }
      ]
    });
    const calls = [
      call({ name: "update_task", args: { task_id: todayTask.id, due_date: TOMORROW } }),
      call({ name: "update_task", args: { task_id: other.id, due_date: TOMORROW } })
    ];
    const intent = viewIntentFor(calls, context);
    expect(intent?.highlight).toEqual([todayTask.id, other.id]);
    expect(intent?.reason).toBe(`moved 2 tasks to ${TOMORROW}`);
  });

  it("excludes tasks sent to a different day than the winning one", () => {
    const calls = [
      call({ name: "update_task", args: { task_id: backlogTask.id, due_date: "2026-09-01" } }),
      call({ name: "update_task", args: { task_id: todayTask.id, due_date: TOMORROW } })
    ];
    const intent = viewIntentFor(calls, ctx());
    expect(intent?.date).toBe(TOMORROW);
    expect(intent?.highlight).toEqual([todayTask.id]);
  });

  it("prefers the undo record's id, so a created task can be flashed", () => {
    const createdId = "task_eeeeeeee-5555-5555-5555-555555555555";
    const intent = viewIntentFor(
      [
        call({
          name: "create_task",
          args: { title: "Fresh" },
          undo: { kind: "delete_task", taskId: createdId }
        })
      ],
      ctx()
    );
    expect(intent?.highlight).toEqual([createdId]);
  });

  it("resolves a short task id the model wrote back to the real one", () => {
    const intent = viewIntentFor(
      [call({ name: "move_to_backlog", args: { task_id: "task_aaaaaaaa" } })],
      ctx()
    );
    expect(intent?.highlight).toEqual([todayTask.id]);
  });

  it("does not repeat an id touched by two calls", () => {
    const calls = [
      call({ name: "update_task", args: { task_id: todayTask.id, due_date: TOMORROW } }),
      call({ name: "update_task", args: { task_id: todayTask.id, due_date: TOMORROW } })
    ];
    expect(viewIntentFor(calls, ctx())?.highlight).toEqual([todayTask.id]);
  });
});

describe("viewIntentFor — robustness", () => {
  it("never throws on a malformed due_date, it just declines to name a day", () => {
    const intent = viewIntentFor(
      [call({ name: "update_task", args: { task_id: todayTask.id, due_date: "next Thursday-ish" } })],
      ctx()
    );
    // Falls back to where the task already lives rather than inventing a date.
    expect(intent?.route).toBe("today");
    expect(intent?.date).toBeUndefined();
  });

  it("tolerates non-object args", () => {
    expect(() => viewIntentFor([call({ name: "update_task", args: "oops" })], ctx())).not.toThrow();
  });

  it("pending writes still steer, because plan/ask mode never executes them", () => {
    const intent = viewIntentFor(
      [call({ name: "move_to_backlog", status: "pending", args: { task_id: todayTask.id } })],
      ctx()
    );
    expect(intent?.route).toBe("backlog");
  });
});
