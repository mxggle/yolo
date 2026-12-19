import { describe, expect, it } from "vitest";
import {
  MAX_NUDGES,
  isDueForAlert,
  isWithinQuietHours,
  loudestChannel,
  nextAlertAt,
  resolveChannel
} from "./policy";
import { evaluateReminders } from "./rules";
import type { Reminder, ReminderChannel, ReminderKind } from "./types";
import type { Task } from "../../types";

const TODAY = "2026-09-05";

function task(overrides: Partial<Task> = {}): Task {
  return {
    id: "t1",
    title: "Write the brief",
    status: "todo",
    estimated_minutes: null,
    due_date: TODAY,
    template_id: null,
    planned_start_time: null,
    planned_end_time: null,
    ...overrides
  } as Task;
}

function at(time: string): Date {
  return new Date(`${TODAY}T${time}:00`);
}

function evaluate(now: Date, tasks: Task[], activeTaskId: string | null = null, elapsed = 0) {
  return evaluateReminders({
    now,
    todayKey: TODAY,
    tasks,
    activeTaskId,
    elapsedSeconds: () => elapsed
  });
}

describe("reminder rules", () => {
  it("says nothing before the planned start", () => {
    expect(evaluate(at("09:00"), [task({ planned_start_time: "09:30" })])).toEqual([]);
  });

  it("raises one start reminder that changes voice as it gets late", () => {
    const planned = [task({ planned_start_time: "09:00" })];

    const onTime = evaluate(at("09:02"), planned);
    expect(onTime).toHaveLength(1);
    expect(onTime[0].title).toBe("Ready to start");

    const late = evaluate(at("09:25"), planned);
    expect(late).toHaveLength(1);
    expect(late[0].id).toBe(onTime[0].id);
    expect(late[0].title).toBe("Still not started");
    expect(late[0].body).toContain("25 min");
  });

  it("keeps an untouched task to a single reminder once its window has closed", () => {
    // The old engine raised `start`, `missed-start` *and* `planned-end` here —
    // three cards for one task nobody touched. This is the pile-up at source.
    const signals = evaluate(at("11:00"), [
      task({ planned_start_time: "09:00", planned_end_time: "10:00" })
    ]);
    expect(signals).toHaveLength(1);
    expect(signals[0].kind).toBe("start");
    expect(signals[0].title).toBe("Planned window passed");
  });

  it("raises the planned end only for work that actually started", () => {
    const started = task({
      status: "doing",
      planned_start_time: "09:00",
      planned_end_time: "10:00"
    });
    const signals = evaluate(at("10:05"), [started], "t1", 3600);
    expect(signals.map((signal) => signal.kind)).toEqual(["planned-end"]);
  });

  it("raises an overrun only while the task is the one running", () => {
    const running = task({ status: "doing", estimated_minutes: 30 });
    expect(evaluate(at("10:00"), [running], "t1", 31 * 60).map((s) => s.kind)).toEqual([
      "overrun"
    ]);
    // Same task, no longer running: history, not a reminder.
    expect(evaluate(at("10:00"), [running], null, 31 * 60)).toEqual([]);
  });

  it("ignores finished, dropped, and other days' tasks", () => {
    const tasks = [
      task({ id: "a", status: "done", planned_start_time: "08:00" }),
      task({ id: "b", status: "dropped", planned_start_time: "08:00" }),
      task({ id: "c", due_date: "2026-09-04", planned_start_time: "08:00" })
    ];
    expect(evaluate(at("12:00"), tasks)).toEqual([]);
  });
});

function reminder(overrides: Partial<Reminder> = {}): Reminder {
  return {
    id: "r1",
    kind: "start",
    taskId: "t1",
    dateKey: TODAY,
    taskTitle: "Write the brief",
    title: "Ready to start",
    body: "Planned for 09:00.",
    dueAt: at("09:00").getTime(),
    createdAt: at("09:00").getTime(),
    lastAlertedAt: 0,
    nudges: 0,
    poppedAt: 0,
    holdUntil: 0,
    seen: false,
    ...overrides
  };
}

const channels: Record<ReminderKind, ReminderChannel> = {
  start: "banner",
  "planned-end": "banner",
  overrun: "silent"
};

function context(overrides: Record<string, unknown> = {}) {
  return {
    now: at("09:00"),
    channels,
    quietHoursEnabled: false,
    quietStart: "22:00",
    quietEnd: "08:00",
    focusGuard: true,
    activeTaskId: null,
    escalate: true,
    ...overrides
  } as Parameters<typeof resolveChannel>[1];
}

describe("reminder policy", () => {
  it("alerts immediately, then on a widening backoff, then goes quiet", () => {
    const base = at("09:00").getTime();
    expect(isDueForAlert(reminder(), base)).toBe(true);

    const once = reminder({ nudges: 1, lastAlertedAt: base });
    expect(isDueForAlert(once, base + 9 * 60_000)).toBe(false);
    expect(isDueForAlert(once, base + 10 * 60_000)).toBe(true);

    const twice = reminder({ nudges: 2, lastAlertedAt: base });
    expect(isDueForAlert(twice, base + 19 * 60_000)).toBe(false);
    expect(isDueForAlert(twice, base + 20 * 60_000)).toBe(true);

    // Spent: it stays in the inbox but stops reaching out on its own.
    const spent = reminder({ nudges: MAX_NUDGES, lastAlertedAt: base });
    expect(nextAlertAt(spent)).toBeNull();
    expect(isDueForAlert(spent, base + 24 * 60 * 60_000)).toBe(false);
  });

  it("holds a snoozed reminder until its hold expires", () => {
    const base = at("09:00").getTime();
    const held = reminder({ holdUntil: base + 30 * 60_000 });
    expect(isDueForAlert(held, base + 29 * 60_000)).toBe(false);
    expect(isDueForAlert(held, base + 30 * 60_000)).toBe(true);
  });

  it("mutes everything during quiet hours, including across midnight", () => {
    expect(isWithinQuietHours(at("23:30"), "22:00", "08:00")).toBe(true);
    expect(isWithinQuietHours(at("03:00"), "22:00", "08:00")).toBe(true);
    expect(isWithinQuietHours(at("09:00"), "22:00", "08:00")).toBe(false);
    expect(
      resolveChannel(reminder(), context({ quietHoursEnabled: true, now: at("23:30") }))
    ).toBe("silent");
  });

  it("holds other tasks' reminders during a focus session but not the running task's", () => {
    expect(resolveChannel(reminder(), context({ activeTaskId: "other" }))).toBe("silent");
    expect(
      resolveChannel(reminder({ kind: "planned-end" }), context({ activeTaskId: "t1" }))
    ).toBe("banner");
  });

  it("escalates the last unanswered nudge to a full-screen alert", () => {
    const nearlySpent = reminder({ nudges: MAX_NUDGES - 1 });
    expect(resolveChannel(nearlySpent, context())).toBe("alert");
    expect(resolveChannel(nearlySpent, context({ escalate: false }))).toBe("banner");
  });

  it("lets a batch speak at its loudest member's level", () => {
    expect(loudestChannel(["silent", "banner", "silent"])).toBe("banner");
    expect(loudestChannel(["banner", "alert"])).toBe("alert");
    expect(loudestChannel(["silent"])).toBe("silent");
  });
});
