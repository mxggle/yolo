import { describe, expect, it } from "vitest";
import type { Task } from "../../../../types";
import {
  buildTriggerContext,
  countOpenToday,
  countOverdue,
  lastActivityAt,
  runningTaskFrom,
  type TriggerSources
} from "./context";
import { DEFAULT_TRIGGER_SWITCHES, EMPTY_TRIGGER_LOG } from "./triggerLog";

const TODAY = "2026-06-23";
const NOW = new Date(2026, 5, 23, 14, 0, 0, 0);

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: "t1",
    title: "Report",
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
    created_at: "x",
    updated_at: "x",
    completed_at: null,
    dropped_at: null,
    ...overrides
  };
}

function sources(overrides: Partial<TriggerSources> = {}): TriggerSources {
  return {
    now: NOW,
    today: TODAY,
    allTasks: [],
    todayEntryCount: 0,
    todayTimelineEvents: [],
    todayRestSessions: [],
    messages: [],
    activeEntry: null,
    activeTask: null,
    closedTaskDurations: {},
    hasKey: true,
    agentBusy: false,
    enabled: DEFAULT_TRIGGER_SWITCHES,
    dailyCap: 3,
    debrief: { enabled: false, time: "23:00", alreadyGenerated: false },
    log: EMPTY_TRIGGER_LOG,
    ...overrides
  };
}

describe("countOpenToday", () => {
  it("counts unfinished tasks due today only", () => {
    const tasks = [
      task({ id: "a" }),
      task({ id: "b", status: "doing" }),
      task({ id: "c", status: "done" }),
      task({ id: "d", status: "dropped" }),
      task({ id: "e", due_date: "2026-06-24" }),
      task({ id: "f", due_date: null }) // backlog is not today's work
    ];
    expect(countOpenToday(tasks, TODAY)).toBe(2);
  });
});

describe("countOverdue", () => {
  it("counts unfinished tasks whose day has passed", () => {
    const tasks = [
      task({ id: "a", due_date: "2026-06-22" }),
      task({ id: "b", due_date: "2026-06-01", status: "paused" }),
      task({ id: "c", due_date: "2026-06-22", status: "done" }),
      task({ id: "d", due_date: TODAY }),
      task({ id: "e", due_date: null })
    ];
    expect(countOverdue(tasks, TODAY)).toBe(2);
  });
});

describe("runningTaskFrom", () => {
  it("counts banked plus open time against the estimate", () => {
    const running = runningTaskFrom(
      sources({
        activeEntry: { task_id: "t1", start_at: new Date(NOW.getTime() - 20 * 60_000).toISOString() },
        activeTask: task({ estimated_minutes: 30 }),
        closedTaskDurations: { t1: 25 * 60 }
      })
    );
    expect(running?.taskId).toBe("t1");
    expect(running?.estimatedMinutes).toBe(30);
    expect(running?.elapsedMinutes).toBeCloseTo(45, 5);
  });

  it("is null with no timer, and when the entry and task disagree", () => {
    expect(runningTaskFrom(sources())).toBeNull();
    expect(
      runningTaskFrom(
        sources({
          activeEntry: { task_id: "other", start_at: NOW.toISOString() },
          activeTask: task({ id: "t1" })
        })
      )
    ).toBeNull();
  });
});

describe("lastActivityAt", () => {
  it("takes the most recent of events, rest, and conversation", () => {
    const older = new Date(NOW.getTime() - 90 * 60_000).toISOString();
    const newer = new Date(NOW.getTime() - 10 * 60_000).toISOString();
    const result = lastActivityAt(
      sources({
        todayTimelineEvents: [{ occurred_at: older }],
        todayRestSessions: [{ start_at: older, end_at: newer }],
        messages: [{ id: "m", role: "user", content: "hi", createdAt: older }]
      })
    );
    expect(result).toBe(newer);
  });

  it("ignores unparsable and future timestamps", () => {
    const good = new Date(NOW.getTime() - 30 * 60_000).toISOString();
    const future = new Date(NOW.getTime() + 60 * 60_000).toISOString();
    const result = lastActivityAt(
      sources({ todayTimelineEvents: [{ occurred_at: "junk" }, { occurred_at: good }, { occurred_at: future }] })
    );
    expect(result).toBe(good);
  });

  it("is null on a day where nothing happened", () => {
    expect(lastActivityAt(sources())).toBeNull();
  });
});

describe("buildTriggerContext", () => {
  it("prunes yesterday's log, so the cap and dedupe start the day clean", () => {
    const ctx = buildTriggerContext(
      sources({ log: { date: "2026-06-22", keys: ["a", "b", "c"], seenDate: "2026-06-22" } })
    );
    expect(ctx.firedKeys).toEqual([]);
    expect(ctx.firedToday).toBe(0);
    expect(ctx.lastSeenDate).toBe("2026-06-22");
  });

  it("carries the counts the gates read", () => {
    const ctx = buildTriggerContext(
      sources({
        allTasks: [task({ id: "a" }), task({ id: "b", due_date: "2026-06-20" })],
        todayEntryCount: 4
      })
    );
    expect(ctx.openTaskCount).toBe(1);
    expect(ctx.overdueTaskCount).toBe(1);
    expect(ctx.todayEntryCount).toBe(4);
  });
});
