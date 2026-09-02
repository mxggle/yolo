import type { TriggerId } from "./types";

/**
 * Dedupe keys name *the occasion*, not the trigger — that is what makes "fire
 * at most once per occasion" a string comparison instead of a policy.
 *
 * They are built here rather than inline so one gate can reason about another's
 * occasion (`morning_brief` stands down when `rollover` already opened the day)
 * without importing it and creating a cycle.
 */
export function dailyKey(id: TriggerId, today: string): string {
  return `${id}:${today}`;
}

export function rolloverKey(today: string): string {
  return dailyKey("rollover", today);
}

export function morningBriefKey(today: string): string {
  return dailyKey("morning_brief", today);
}

export function eveningDebriefKey(today: string): string {
  return dailyKey("evening_debrief", today);
}

/** One nudge per task per day: a long task is one occasion, not one per tick. */
export function overrunKey(today: string, taskId: string): string {
  return `overrun:${today}:${taskId}`;
}

/**
 * One nudge per *stretch* of inactivity. Anchoring on the last activity means
 * doing anything at all — starting a timer, finishing a task, replying — ends
 * the occasion, so drift can never turn into a 45-minute metronome.
 */
export function idleDriftKey(today: string, lastActivityAt: string): string {
  return `idle_drift:${today}:${lastActivityAt}`;
}
