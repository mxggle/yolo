import { describe, expect, it } from "vitest";
import { isFiring, selectFiringTrigger, selectTrigger, TRIGGERS } from "./registry";
import type { TriggerContext } from "./types";

const TODAY = "2026-06-23";

function at(hours: number, minutes = 0): Date {
  return new Date(2026, 5, 23, hours, minutes, 0, 0);
}

function ctx(overrides: Partial<TriggerContext> = {}): TriggerContext {
  return {
    now: at(8),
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

describe("selectTrigger", () => {
  it("fires the morning brief on an ordinary morning", () => {
    const decision = selectTrigger(ctx());
    expect(decision.fire).toBe(true);
    expect(decision.fire && decision.label).toBe("Morning brief");
  });

  it("caps a triggered run at `ask` no matter what (invariant 11)", () => {
    const decision = selectTrigger(ctx());
    expect(decision.fire && decision.ceiling).toBe("ask");
  });

  it("refuses without a provider key, and while the assistant is busy", () => {
    expect(selectTrigger(ctx({ hasKey: false }))).toEqual({
      fire: false,
      why: "no provider key configured"
    });
    expect(selectTrigger(ctx({ agentBusy: true }))).toEqual({
      fire: false,
      why: "the assistant is already busy"
    });
  });

  it("with every trigger off, nothing ever fires", () => {
    const allOff = ctx({
      now: at(8),
      overdueTaskCount: 5,
      lastSeenDate: "2026-06-22",
      running: { taskId: "t1", title: "Report", elapsedMinutes: 300, estimatedMinutes: 30 },
      todayEntryCount: 9,
      debrief: { enabled: true, time: "00:00", alreadyGenerated: false },
      enabled: {
        morning_brief: false,
        rollover: false,
        overrun: false,
        idle_drift: false,
        evening_debrief: false
      }
    });
    const decision = selectTrigger(allOff);
    expect(decision.fire).toBe(false);
    expect(decision.fire === false && decision.why).toContain("off");
  });

  it("only one trigger speaks per tick, in priority order", () => {
    const both = ctx({
      now: at(8),
      lastSeenDate: "2026-06-22",
      overdueTaskCount: 4,
      running: { taskId: "t1", title: "Report", elapsedMinutes: 90, estimatedMinutes: 30 }
    });
    const result = selectFiringTrigger(both);
    expect(isFiring(result) && result.id).toBe("overrun");
  });
});

describe("dedupe", () => {
  it("never fires the same occasion twice", () => {
    const first = selectTrigger(ctx());
    expect(first.fire).toBe(true);
    const key = first.fire ? first.dedupeKey : "";

    const second = selectTrigger(ctx({ firedKeys: [key], firedToday: 1 }));
    // The morning brief is spent; nothing else qualifies on this quiet morning.
    expect(second.fire).toBe(false);
    expect(second.fire === false && second.why).toContain("already fired");
  });

  it("lets a different occasion of the same trigger through", () => {
    const yesterdaysKey = "morning_brief:2026-06-22";
    const decision = selectTrigger(ctx({ firedKeys: [yesterdaysKey], firedToday: 1 }));
    expect(decision.fire).toBe(true);
  });
});

describe("daily cap", () => {
  it("goes quiet once the day's budget is spent", () => {
    const decision = selectTrigger(ctx({ firedToday: 3, dailyCap: 3 }));
    expect(decision).toEqual({ fire: false, why: "daily cap reached (3/3)" });
  });

  it("still fires below the cap", () => {
    expect(selectTrigger(ctx({ firedToday: 2, dailyCap: 3 })).fire).toBe(true);
  });

  it("a cap of zero silences the layer entirely", () => {
    const loud = ctx({
      now: at(8),
      overdueTaskCount: 5,
      lastSeenDate: "2026-06-22",
      running: { taskId: "t1", title: "Report", elapsedMinutes: 300, estimatedMinutes: 30 },
      dailyCap: 0
    });
    expect(selectTrigger(loud).fire).toBe(false);
  });

  it("is configurable upward", () => {
    expect(selectTrigger(ctx({ firedToday: 4, dailyCap: 6 })).fire).toBe(true);
  });
});

describe("resilience", () => {
  it("a gate that throws is skipped, not propagated (invariant 13's discipline)", () => {
    const exploding = {
      id: "morning_brief" as const,
      evaluate(): never {
        throw new Error("boom");
      }
    };
    const decision = selectTrigger(ctx(), [exploding]);
    expect(decision).toEqual({ fire: false, why: "morning_brief: threw" });
  });
});
