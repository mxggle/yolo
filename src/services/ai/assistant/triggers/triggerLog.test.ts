import { describe, expect, it } from "vitest";
import {
  appendFired,
  DEFAULT_TRIGGER_SWITCHES,
  EMPTY_TRIGGER_LOG,
  markSeen,
  normalizeTriggerSwitches,
  parseLog,
  pruneLog
} from "./triggerLog";

describe("pruneLog", () => {
  it("empties the day's keys when the date rolls over, but keeps `seenDate`", () => {
    const yesterday = { date: "2026-06-22", keys: ["morning_brief:2026-06-22"], seenDate: "2026-06-22" };
    const pruned = pruneLog(yesterday, "2026-06-23");
    expect(pruned).toEqual({ date: "2026-06-23", keys: [], seenDate: "2026-06-22" });
  });

  it("leaves the same day untouched, by identity", () => {
    const today = { date: "2026-06-23", keys: ["a"], seenDate: "2026-06-23" };
    expect(pruneLog(today, "2026-06-23")).toBe(today);
  });
});

describe("appendFired", () => {
  it("records a key and spends one of the day's budget", () => {
    const log = appendFired(EMPTY_TRIGGER_LOG, "2026-06-23", "morning_brief:2026-06-23");
    expect(log.keys).toEqual(["morning_brief:2026-06-23"]);
  });

  it("is idempotent, so a double tick can't spend the budget twice", () => {
    const once = appendFired(EMPTY_TRIGGER_LOG, "2026-06-23", "k");
    const twice = appendFired(once, "2026-06-23", "k");
    expect(twice.keys).toEqual(["k"]);
  });

  it("prunes first, so yesterday's keys never count against today's cap", () => {
    const yesterday = { date: "2026-06-22", keys: ["a", "b", "c"], seenDate: "2026-06-22" };
    expect(appendFired(yesterday, "2026-06-23", "d").keys).toEqual(["d"]);
  });
});

describe("markSeen", () => {
  it("records today, and is a no-op once recorded", () => {
    const seen = markSeen(EMPTY_TRIGGER_LOG, "2026-06-23");
    expect(seen.seenDate).toBe("2026-06-23");
    expect(markSeen(seen, "2026-06-23")).toBe(seen);
  });
});

describe("parseLog", () => {
  it("round-trips a well-formed value", () => {
    const log = { date: "2026-06-23", keys: ["a"], seenDate: "2026-06-22" };
    expect(parseLog(JSON.stringify(log))).toEqual(log);
  });

  it("degrades to an empty log rather than throwing", () => {
    expect(parseLog(null)).toEqual(EMPTY_TRIGGER_LOG);
    expect(parseLog("not json")).toEqual(EMPTY_TRIGGER_LOG);
    expect(parseLog("[1,2,3]")).toEqual({ date: "", keys: [], seenDate: null });
    expect(parseLog('{"keys":[1,"ok",null]}')).toEqual({ date: "", keys: ["ok"], seenDate: null });
  });
});

describe("normalizeTriggerSwitches", () => {
  it("fills a missing key with its default instead of a falsy undefined", () => {
    const partial = normalizeTriggerSwitches({ morning_brief: false });
    expect(partial.morning_brief).toBe(false);
    expect(partial.overrun).toBe(DEFAULT_TRIGGER_SWITCHES.overrun);
  });

  it("ignores junk values and missing input", () => {
    expect(normalizeTriggerSwitches(undefined)).toEqual(DEFAULT_TRIGGER_SWITCHES);
    expect(normalizeTriggerSwitches({ overrun: "yes" } as never)).toEqual(DEFAULT_TRIGGER_SWITCHES);
  });

  it("ships idle_drift off — the naggiest gate is opt-in", () => {
    expect(DEFAULT_TRIGGER_SWITCHES.idle_drift).toBe(false);
  });
});
