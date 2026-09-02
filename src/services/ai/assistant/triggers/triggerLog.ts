import { TRIGGER_IDS, type TriggerId } from "./types";

/**
 * What the trigger layer remembers between ticks (and between launches): which
 * occasions already spoke today, and which day the app last evaluated on.
 *
 * It is deliberately *not* a database table. Losing it costs at most one
 * duplicate nudge, and a nudge is not a record of anything — `task_timeline_events`
 * already holds everything durable. The pure half is here; the localStorage
 * edge is three tiny try/catch wrappers at the bottom.
 */
export type TriggerLog = {
  /** The day `keys` belongs to. */
  date: string;
  /** Dedupe keys already fired on `date`, oldest first. Its length is also the
   *  count the daily cap is measured against. */
  keys: string[];
  /** The last day the layer actually evaluated. Drives `rollover`. */
  seenDate: string | null;
};

export const EMPTY_TRIGGER_LOG: TriggerLog = { date: "", keys: [], seenDate: null };

const STORAGE_KEY = "fl:agentTriggerLog";

/** A new day empties the fired keys but keeps `seenDate` — that gap *is* the
 *  rollover signal. */
export function pruneLog(log: TriggerLog, today: string): TriggerLog {
  if (log.date === today) return log;
  return { date: today, keys: [], seenDate: log.seenDate };
}

/** Record one fired occasion. Idempotent, so a double-tick can't spend two of
 *  the day's budget on the same nudge. */
export function appendFired(log: TriggerLog, today: string, key: string): TriggerLog {
  const pruned = pruneLog(log, today);
  if (pruned.keys.includes(key)) return pruned;
  return { ...pruned, keys: [...pruned.keys, key] };
}

export function markSeen(log: TriggerLog, today: string): TriggerLog {
  const pruned = pruneLog(log, today);
  if (pruned.seenDate === today) return pruned;
  return { ...pruned, seenDate: today };
}

/** Tolerant parse: any shape that isn't recognizably a log is simply a fresh
 *  one. A corrupt value must never throw on a background tick. */
export function parseLog(raw: string | null): TriggerLog {
  if (!raw) return EMPTY_TRIGGER_LOG;
  try {
    const parsed = JSON.parse(raw) as Partial<TriggerLog> | null;
    if (!parsed || typeof parsed !== "object") return EMPTY_TRIGGER_LOG;
    return {
      date: typeof parsed.date === "string" ? parsed.date : "",
      keys: Array.isArray(parsed.keys) ? parsed.keys.filter((k): k is string => typeof k === "string") : [],
      seenDate: typeof parsed.seenDate === "string" ? parsed.seenDate : null
    };
  } catch {
    return EMPTY_TRIGGER_LOG;
  }
}

// ── localStorage edge ───────────────────────────────────────────────────────

export function readTriggerLog(): TriggerLog {
  try {
    return parseLog(localStorage.getItem(STORAGE_KEY));
  } catch {
    return EMPTY_TRIGGER_LOG;
  }
}

export function writeTriggerLog(log: TriggerLog): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(log));
  } catch {
    // A full or unavailable store degrades to "may nudge twice", never to a throw.
  }
}

/** Test/debug helper: forget everything the layer thinks it has said today. */
export function clearTriggerLog(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

/** Settings shape for the per-trigger switches, kept next to the log so both
 *  halves of "should this fire" have one home. */
export type TriggerSwitches = Record<TriggerId, boolean>;

/**
 * Shipping defaults. The three that earn their interruption are on; `idle_drift`
 * — the one that speaks when *nothing* happened — is opt-in, because being told
 * you are drifting is the easiest of these to resent.
 *
 * `evening_debrief` being on here does **not** turn debriefs on for anyone: its
 * gate still requires `debriefAutoEnabled`, which ships false. Two switches, and
 * the older, more specific one wins — that is what keeps folding the debrief
 * into this layer a refactor rather than a behavior change.
 */
/**
 * Defaults follow the product's own rhythm — *plan the day, run one focus,
 * review the truth*.
 *
 * Triggers that sit at the **boundaries** of a day ship on: the morning brief
 * and yesterday's leftovers are the "plan" beat, the evening debrief is the
 * "review" beat. Each fires once, where a person is already stopping to think.
 *
 * Triggers that fire **inside** a focus ship off. The middle beat is *run one
 * focus*; an agent that interrupts it is arguing with the product it lives in.
 * `overrun` is the most on-brand thing the agent can notice — an estimate going
 * wrong while it goes wrong — so it is one switch away, but the user turns it
 * on rather than meeting it uninvited.
 */
export const DEFAULT_TRIGGER_SWITCHES: TriggerSwitches = {
  morning_brief: true,
  rollover: true,
  overrun: false,
  idle_drift: false,
  evening_debrief: true
};

/**
 * Fill in anything a stored value is missing. Settings persist as JSON, so a
 * record written by an older build (or hand-edited) can be partial; a missing
 * key must read as its default, never as `undefined` — which would silently be
 * falsy and disable a trigger the user never turned off.
 */
export function normalizeTriggerSwitches(value: Partial<TriggerSwitches> | undefined | null): TriggerSwitches {
  const result = { ...DEFAULT_TRIGGER_SWITCHES };
  if (!value || typeof value !== "object") return result;
  for (const id of TRIGGER_IDS) {
    const stored = (value as Record<string, unknown>)[id];
    if (typeof stored === "boolean") result[id] = stored;
  }
  return result;
}
