import { describe, expect, it } from "vitest";
import { eveningDebriefTrigger } from "./eveningDebrief";
import { idleDriftTrigger } from "./idleDrift";
import { morningBriefTrigger } from "./morningBrief";
import { overrunTrigger } from "./overrun";
import { rolloverTrigger } from "./rollover";
import { rolloverKey } from "./keys";
import { TRIGGERS } from "./registry";
import type { TriggerContext } from "./types";

const TODAY = "2026-06-23";

/** 2026-06-23 at a local wall-clock time. Gates read local hours, so building
 *  dates from components (not ISO strings) keeps these tests timezone-proof. */
function at(hours: number, minutes = 0): Date {
  return new Date(2026, 5, 23, hours, minutes, 0, 0);
}

function ctx(overrides: Partial<TriggerContext> = {}): TriggerContext {
  return {
    now: at(9),
    today: TODAY,
    enabled: {
      morning_brief: true,
      rollover: true,
      overrun: true,
      idle_drift: true,
      evening_debrief: true
    },
    hasKey: true,
    agentBusy: false,
    openTaskCount: 3,
    overdueTaskCount: 0,
    todayEntryCount: 0,
    running: null,
    lastActivityAt: null,
    lastSeenDate: TODAY,
    debrief: { enabled: false, time: "23:00", alreadyGenerated: false },
    firedKeys: [],
    firedToday: 0,
    dailyCap: 3,
    ...overrides
  };
}

describe("gates are pure", () => {
  it("returns the same decision for the same input, and mutates nothing", () => {
    for (const trigger of TRIGGERS) {
      const input = ctx({
        now: at(9, 30),
        overdueTaskCount: 2,
        lastSeenDate: "2026-06-22",
        running: { taskId: "t1", title: "Report", elapsedMinutes: 90, estimatedMinutes: 30 },
        lastActivityAt: new Date(at(9, 30).getTime() - 60 * 60_000).toISOString(),
        todayEntryCount: 4,
        debrief: { enabled: true, time: "08:00", alreadyGenerated: false }
      });
      const before = JSON.stringify(input);
      const first = trigger.evaluate(input);
      const second = trigger.evaluate(input);
      expect(second).toEqual(first);
      expect(JSON.stringify(input)).toBe(before);
    }
  });

  it("every firing decision carries the `ask` ceiling", () => {
    const inputs: TriggerContext[] = [
      ctx({ now: at(9) }),
      ctx({ now: at(9), lastSeenDate: "2026-06-22", overdueTaskCount: 1 }),
      ctx({ running: { taskId: "t1", title: "Report", elapsedMinutes: 60, estimatedMinutes: 30 } }),
      ctx({
        now: at(14),
        lastActivityAt: new Date(at(14).getTime() - 90 * 60_000).toISOString()
      }),
      ctx({
        now: at(23, 5),
        todayEntryCount: 2,
        debrief: { enabled: true, time: "23:00", alreadyGenerated: false }
      })
    ];
    const fired = inputs.flatMap((input) =>
      TRIGGERS.map((trigger) => trigger.evaluate(input)).filter((d) => d.fire)
    );
    expect(fired.length).toBeGreaterThan(0);
    for (const decision of fired) {
      expect(decision.fire && decision.ceiling).toBe("ask");
    }
  });
});

describe("morning_brief", () => {
  it("fires in the morning when there is something to brief on", () => {
    const decision = morningBriefTrigger.evaluate(ctx({ now: at(8, 15) }));
    expect(decision.fire).toBe(true);
    expect(decision.fire && decision.dedupeKey).toBe(`morning_brief:${TODAY}`);
    expect(decision.fire && decision.prompt).toContain(TODAY);
  });

  it("does not fire outside the morning window", () => {
    expect(morningBriefTrigger.evaluate(ctx({ now: at(3, 59) }))).toEqual({
      fire: false,
      why: "not the morning"
    });
    expect(morningBriefTrigger.evaluate(ctx({ now: at(12) }))).toEqual({
      fire: false,
      why: "not the morning"
    });
  });

  it("does not fire on an empty day", () => {
    const decision = morningBriefTrigger.evaluate(ctx({ openTaskCount: 0, overdueTaskCount: 0 }));
    expect(decision).toEqual({ fire: false, why: "nothing scheduled to brief on" });
  });

  it("stands down when rollover already opened the day", () => {
    const decision = morningBriefTrigger.evaluate(ctx({ firedKeys: [rolloverKey(TODAY)] }));
    expect(decision).toEqual({ fire: false, why: "rollover already opened the day" });
  });
});

describe("rollover", () => {
  it("fires on the first tick of a new day with work behind", () => {
    const decision = rolloverTrigger.evaluate(
      ctx({ lastSeenDate: "2026-06-22", overdueTaskCount: 2 })
    );
    expect(decision.fire).toBe(true);
    expect(decision.fire && decision.dedupeKey).toBe(`rollover:${TODAY}`);
    expect(decision.fire && decision.prompt).toContain("2 unfinished tasks");
  });

  it("does not fire without a day change, without leftovers, or at night", () => {
    expect(rolloverTrigger.evaluate(ctx({ lastSeenDate: TODAY, overdueTaskCount: 2 }))).toEqual({
      fire: false,
      why: "still the same day"
    });
    expect(rolloverTrigger.evaluate(ctx({ lastSeenDate: null }))).toEqual({
      fire: false,
      why: "no previous day recorded"
    });
    expect(
      rolloverTrigger.evaluate(ctx({ lastSeenDate: "2026-06-22", overdueTaskCount: 0 }))
    ).toEqual({ fire: false, why: "nothing left behind" });
    expect(
      rolloverTrigger.evaluate(
        ctx({ now: at(23, 30), lastSeenDate: "2026-06-22", overdueTaskCount: 2 })
      )
    ).toEqual({ fire: false, why: "outside waking hours" });
  });
});

describe("overrun", () => {
  it("fires once the running task passes 1.5x its estimate", () => {
    const decision = overrunTrigger.evaluate(
      ctx({ running: { taskId: "t7", title: "Report", elapsedMinutes: 45, estimatedMinutes: 30 } })
    );
    expect(decision.fire).toBe(true);
    expect(decision.fire && decision.dedupeKey).toBe(`overrun:${TODAY}:t7`);
    expect(decision.fire && decision.prompt).toContain("Report");
  });

  it("does not fire just below the threshold, with no timer, or with no estimate", () => {
    expect(
      overrunTrigger.evaluate(
        ctx({ running: { taskId: "t7", title: "Report", elapsedMinutes: 44.9, estimatedMinutes: 30 } })
      )
    ).toEqual({ fire: false, why: "still within 1.5x the estimate" });
    expect(overrunTrigger.evaluate(ctx({ running: null }))).toEqual({
      fire: false,
      why: "no timer running"
    });
    expect(
      overrunTrigger.evaluate(
        ctx({ running: { taskId: "t7", title: "Report", elapsedMinutes: 500, estimatedMinutes: null } })
      )
    ).toEqual({ fire: false, why: "task has no estimate" });
  });
});

describe("idle_drift", () => {
  const idleFor = (minutes: number, now = at(14)) =>
    ctx({ now, lastActivityAt: new Date(now.getTime() - minutes * 60_000).toISOString() });

  it("fires after 45 quiet minutes with open work", () => {
    const decision = idleDriftTrigger.evaluate(idleFor(50));
    expect(decision.fire).toBe(true);
    expect(decision.fire && decision.prompt).toContain("50 minutes");
  });

  it("keys the occasion to the idle stretch, so activity ends it", () => {
    const first = idleDriftTrigger.evaluate(idleFor(50));
    const later = idleDriftTrigger.evaluate(idleFor(50, at(16)));
    expect(first.fire && later.fire && first.dedupeKey).not.toBe(later.fire && later.dedupeKey);
  });

  it("does not fire while a timer runs, with no open work, too early, or at night", () => {
    expect(
      idleDriftTrigger.evaluate({
        ...idleFor(90),
        running: { taskId: "t1", title: "x", elapsedMinutes: 5, estimatedMinutes: 60 }
      })
    ).toEqual({ fire: false, why: "a timer is running" });
    expect(idleDriftTrigger.evaluate({ ...idleFor(90), openTaskCount: 0 })).toEqual({
      fire: false,
      why: "no open tasks"
    });
    expect(idleDriftTrigger.evaluate(idleFor(90, at(23)))).toEqual({
      fire: false,
      why: "outside working hours"
    });
    expect(idleDriftTrigger.evaluate(idleFor(44))).toEqual({ fire: false, why: "recent activity" });
    expect(idleDriftTrigger.evaluate(ctx({ now: at(14), lastActivityAt: null }))).toEqual({
      fire: false,
      why: "no activity recorded to measure against"
    });
  });
});

describe("evening_debrief", () => {
  const enabled = { enabled: true, time: "23:00", alreadyGenerated: false };

  it("fires at or after the configured time when there is something to debrief", () => {
    const decision = eveningDebriefTrigger.evaluate(
      ctx({ now: at(23), todayEntryCount: 3, debrief: enabled })
    );
    expect(decision.fire).toBe(true);
    expect(decision.fire && decision.dedupeKey).toBe(`evening_debrief:${TODAY}`);
  });

  it("AI-DEBRIEF-02: once per day, after the configured time, only when enabled with entries", () => {
    const base = { now: at(23, 30), todayEntryCount: 3, debrief: enabled };
    expect(eveningDebriefTrigger.evaluate(ctx(base)).fire).toBe(true);
    expect(eveningDebriefTrigger.evaluate(ctx({ ...base, now: at(22, 59) }))).toEqual({
      fire: false,
      why: "before the debrief time"
    });
    expect(
      eveningDebriefTrigger.evaluate(ctx({ ...base, debrief: { ...enabled, enabled: false } }))
    ).toEqual({ fire: false, why: "auto debrief is off" });
    expect(eveningDebriefTrigger.evaluate(ctx({ ...base, todayEntryCount: 0 }))).toEqual({
      fire: false,
      why: "no focus sessions to debrief"
    });
    expect(
      eveningDebriefTrigger.evaluate(ctx({ ...base, debrief: { ...enabled, alreadyGenerated: true } }))
    ).toEqual({ fire: false, why: "already written today" });
  });

  it("treats a malformed time as disabled", () => {
    expect(
      eveningDebriefTrigger.evaluate(
        ctx({ now: at(23, 30), todayEntryCount: 3, debrief: { ...enabled, time: "oops" } })
      )
    ).toEqual({ fire: false, why: "debrief time is malformed" });
  });
});
