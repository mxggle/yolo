import { describe, expect, it } from "vitest";
import { BACKLOG_KEY, pendingTaskId, projectPending, targetTaskIdFor } from "./pendingOverlay";
import type { OverlayRow } from "./pendingOverlay";
import type { ToolCallRecord } from "./agentTools/types";
import type { Task } from "../../../types";

const TODAY = "2026-08-20";
const TOMORROW = "2026-08-21";

function task(overrides: Partial<Task> & { id: string }): Task {
  return {
    title: "A task",
    description: null,
    category_id: null,
    status: "todo",
    priority: "medium",
    estimated_minutes: 30,
    due_date: TODAY,
    template_id: null,
    planned_start_time: null,
    planned_end_time: null,
    sort_order: null,
    created_at: "2026-08-19T09:00:00.000Z",
    updated_at: "2026-08-19T09:00:00.000Z",
    completed_at: null,
    dropped_at: null,
    ...overrides
  };
}

const WRITES = new Set([
  "create_task",
  "update_task",
  "start_task",
  "pause_task",
  "complete_task",
  "drop_task",
  "move_to_backlog",
  "revert_changes"
]);

let seq = 0;
function call(overrides: Partial<ToolCallRecord> & { name: string }): ToolCallRecord {
  return {
    id: `call-${++seq}`,
    args: {},
    category: WRITES.has(overrides.name) ? "write" : "read",
    destructive: false,
    summary: overrides.name,
    status: "pending",
    ...overrides
  };
}

const spec = task({ id: "task_aaaaaaaa-1111-1111-1111-111111111111", title: "Write spec" });
const paper = task({
  id: "task_bbbbbbbb-2222-2222-2222-222222222222",
  title: "Read paper",
  priority: "low",
  estimated_minutes: 45
});
const TASKS = [spec, paper];
const OPTIONS = { today: TODAY };

function only(rows: OverlayRow[]): OverlayRow {
  expect(rows).toHaveLength(1);
  return rows[0];
}

describe("projectPending — what does not project", () => {
  it("returns nothing for no calls", () => {
    const { rows, byDate } = projectPending(TASKS, [], OPTIONS);
    expect(rows).toEqual([]);
    expect(byDate.size).toBe(0);
  });

  it("ignores every status except pending", () => {
    const statuses = ["executed", "failed", "reverted", "dismissed"] as const;
    for (const status of statuses) {
      const calls = [call({ name: "update_task", status, args: { task_id: spec.id, title: "Nope" } })];
      expect(projectPending(TASKS, calls, OPTIONS).rows).toEqual([]);
    }
  });

  it("ignores reads and unmapped writes", () => {
    const calls = [call({ name: "list_tasks" }), call({ name: "revert_changes" })];
    expect(projectPending(TASKS, calls, OPTIONS).rows).toEqual([]);
  });

  it("drops a no-op edit rather than showing an empty change", () => {
    const calls = [call({ name: "update_task", args: { task_id: spec.id, title: spec.title } })];
    expect(projectPending(TASKS, calls, OPTIONS).rows).toEqual([]);
  });

  it("never mutates the tasks it is given", () => {
    const before = structuredClone(TASKS);
    projectPending(TASKS, [call({ name: "update_task", args: { task_id: spec.id, title: "Edited" } })], OPTIONS);
    expect(TASKS).toEqual(before);
  });
});

describe("projectPending — create", () => {
  it("projects a create as a created row that defaults to today", () => {
    const created = call({ name: "create_task", args: { title: "Draft the memo" } });
    const { rows, byDate } = projectPending(TASKS, [created], OPTIONS);
    const row = only(rows);

    expect(row.kind).toBe("created");
    expect(row.callId).toBe(created.id);
    expect(row.task.title).toBe("Draft the memo");
    expect(row.task.due_date).toBe(TODAY);
    expect(row.task.status).toBe("todo");
    expect(row.task.priority).toBe("medium");
    // Not a real id, and not a real timestamp: a projection must never pass for
    // a stored row (invariant 10).
    expect(row.task.id).toBe(pendingTaskId(created.id));
    expect(row.task.created_at).toBe("");
    expect(byDate.get(TODAY)).toEqual([row]);
  });

  it("carries the fields the call actually named", () => {
    const created = call({
      name: "create_task",
      args: {
        title: "Review PR",
        priority: "high",
        estimated_minutes: 25,
        due_date: "tomorrow",
        planned_start_time: "09:30",
        category: "Deep work"
      }
    });
    const { rows, byDate } = projectPending(TASKS, [created], {
      today: TODAY,
      categories: [{ id: "cat-1", name: "Deep work" }]
    });
    const row = only(rows);

    expect(row.task).toMatchObject({
      title: "Review PR",
      priority: "high",
      estimated_minutes: 25,
      due_date: TOMORROW,
      planned_start_time: "09:30",
      category_id: "cat-1"
    });
    expect(byDate.get(TOMORROW)).toEqual([row]);
  });

  it("projects an explicit null due_date into the backlog bucket", () => {
    const created = call({ name: "create_task", args: { title: "Someday thing", due_date: null } });
    const { rows, byDate } = projectPending(TASKS, [created], OPTIONS);
    expect(only(rows).task.due_date).toBeNull();
    expect(byDate.get(BACKLOG_KEY)).toHaveLength(1);
  });

  it("skips a create with no usable title", () => {
    expect(projectPending(TASKS, [call({ name: "create_task", args: {} })], OPTIONS).rows).toEqual([]);
  });
});

describe("projectPending — update and `changed`", () => {
  it("reports exactly the fields that differ", () => {
    const edit = call({
      name: "update_task",
      args: { task_id: spec.id, due_date: TOMORROW, estimated_minutes: 60 }
    });
    const row = only(projectPending(TASKS, [edit], OPTIONS).rows);

    expect(row.kind).toBe("updated");
    if (row.kind !== "updated") return;
    expect(row.before).toEqual(spec);
    expect(row.task.due_date).toBe(TOMORROW);
    expect(row.task.estimated_minutes).toBe(60);
    expect(row.changed.sort()).toEqual(["due_date", "estimated_minutes"]);
    // Untouched fields ride through unchanged.
    expect(row.task.title).toBe(spec.title);
    expect(row.task.id).toBe(spec.id);
  });

  it("resolves a short task ref the way the write tools do", () => {
    const edit = call({ name: "update_task", args: { task_id: "task_aaaaaaaa", title: "Write the spec" } });
    const row = only(projectPending(TASKS, [edit], OPTIONS).rows);
    expect(row.task.id).toBe(spec.id);
    if (row.kind === "updated") expect(row.changed).toEqual(["title"]);
  });

  it("projects lifecycle calls as a status change", () => {
    const running = [task({ ...spec, status: "doing" }), paper];
    expect(only(projectPending(TASKS, [call({ name: "start_task", args: { task_id: spec.id } })], OPTIONS).rows).task.status).toBe("doing");
    expect(only(projectPending(TASKS, [call({ name: "complete_task", args: { task_id: spec.id } })], OPTIONS).rows).task.status).toBe("done");
    // pause_task carries no task_id — it acts on whatever is running.
    const paused = only(projectPending(running, [call({ name: "pause_task", args: {} })], OPTIONS).rows);
    expect(paused.task.id).toBe(spec.id);
    expect(paused.task.status).toBe("paused");
  });

  it("groups an updated row under the date it lands on, not the one it left", () => {
    const edit = call({ name: "update_task", args: { task_id: spec.id, due_date: TOMORROW } });
    const { byDate } = projectPending(TASKS, [edit], OPTIONS);
    expect(byDate.get(TOMORROW)).toHaveLength(1);
    expect(byDate.has(TODAY)).toBe(false);
  });
});

describe("projectPending — removal", () => {
  it("projects move_to_backlog and drop_task as removed rows", () => {
    const moved = only(projectPending(TASKS, [call({ name: "move_to_backlog", args: { task_id: spec.id } })], OPTIONS).rows);
    expect(moved.kind).toBe("removed");
    expect(moved.task.id).toBe(spec.id);

    const dropped = only(projectPending(TASKS, [call({ name: "drop_task", args: { task_id: paper.id } })], OPTIONS).rows);
    expect(dropped.kind).toBe("removed");
    expect(dropped.task.id).toBe(paper.id);
  });

  it("treats update_task status:dropped as a removal, like drop_task", () => {
    const edit = call({ name: "update_task", args: { task_id: spec.id, status: "dropped" } });
    expect(only(projectPending(TASKS, [edit], OPTIONS).rows).kind).toBe("removed");
  });

  it("keeps a removed row on the date it still sits on", () => {
    const { byDate } = projectPending(TASKS, [call({ name: "move_to_backlog", args: { task_id: spec.id } })], OPTIONS);
    expect(byDate.get(TODAY)).toHaveLength(1);
  });
});

describe("projectPending — several pending calls against one task", () => {
  it("folds them into a single row showing the end state", () => {
    const calls = [
      call({ name: "update_task", args: { task_id: spec.id, due_date: TOMORROW } }),
      call({ name: "update_task", args: { task_id: spec.id, planned_start_time: "14:00" } })
    ];
    const row = only(projectPending(TASKS, calls, OPTIONS).rows);

    if (row.kind !== "updated") throw new Error("expected an updated row");
    expect(row.task.due_date).toBe(TOMORROW);
    expect(row.task.planned_start_time).toBe("14:00");
    // `changed` is measured against the stored task, never the intermediate step.
    expect(row.changed.sort()).toEqual(["due_date", "planned_start_time"]);
    expect(row.before).toEqual(spec);
    // The row carries the last contributing call, so Apply from the canvas
    // resolves the fold in the order the agent proposed it.
    expect(row.callId).toBe(calls[1].id);
  });

  it("lets a later call overwrite an earlier one instead of showing both", () => {
    const calls = [
      call({ name: "update_task", args: { task_id: spec.id, due_date: TOMORROW } }),
      call({ name: "update_task", args: { task_id: spec.id, due_date: TODAY } })
    ];
    expect(projectPending(TASKS, calls, OPTIONS).rows).toEqual([]);
  });

  it("a removal wins over edits queued after it", () => {
    const calls = [
      call({ name: "drop_task", args: { task_id: spec.id } }),
      call({ name: "update_task", args: { task_id: spec.id, title: "Too late" } })
    ];
    const row = only(projectPending(TASKS, calls, OPTIONS).rows);
    expect(row.kind).toBe("removed");
    expect(row.task.title).toBe(spec.title);
  });

  it("keeps one row per task across a multi-task proposal", () => {
    const calls = [
      call({ name: "update_task", args: { task_id: spec.id, due_date: TOMORROW } }),
      call({ name: "update_task", args: { task_id: paper.id, priority: "high" } }),
      call({ name: "create_task", args: { title: "New thing" } }),
      call({ name: "update_task", args: { task_id: spec.id, estimated_minutes: 15 } })
    ];
    const { rows } = projectPending(TASKS, calls, OPTIONS);
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.kind)).toEqual(["updated", "updated", "created"]);
  });
});

describe("projectPending — calls pointing at a task that is gone", () => {
  it("skips an update whose task id no longer resolves", () => {
    const calls = [call({ name: "update_task", args: { task_id: "task_deadbeef", title: "Ghost" } })];
    expect(projectPending(TASKS, calls, OPTIONS).rows).toEqual([]);
  });

  it("skips removals and lifecycle calls for a vanished task too", () => {
    const calls = [
      call({ name: "drop_task", args: { task_id: "task_deadbeef" } }),
      call({ name: "move_to_backlog", args: { task_id: "task_deadbeef" } }),
      call({ name: "start_task", args: { task_id: "task_deadbeef" } })
    ];
    expect(projectPending(TASKS, calls, OPTIONS).rows).toEqual([]);
  });

  it("skips pause_task when nothing is running", () => {
    expect(projectPending(TASKS, [call({ name: "pause_task", args: {} })], OPTIONS).rows).toEqual([]);
  });

  it("still projects the calls around the vanished one", () => {
    const calls = [
      call({ name: "update_task", args: { task_id: "task_deadbeef", title: "Ghost" } }),
      call({ name: "update_task", args: { task_id: paper.id, priority: "high" } })
    ];
    const row = only(projectPending(TASKS, calls, OPTIONS).rows);
    expect(row.task.id).toBe(paper.id);
  });

  it("resolves nothing for an ambiguous or empty ref", () => {
    expect(targetTaskIdFor(TASKS, call({ name: "update_task", args: { task_id: "" } }))).toBeUndefined();
    expect(targetTaskIdFor(TASKS, call({ name: "update_task", args: {} }))).toBeUndefined();
    expect(targetTaskIdFor(TASKS, call({ name: "update_task", args: { task_id: spec.id } }))).toBe(spec.id);
  });
});
