import type { PermissionLevel } from "../agentTools/types";

/**
 * The trigger layer (W7, docs/agent-first-plan.md §2.3).
 *
 * Something that only works when called is a tool; something that speaks up at
 * the right moment is a partner. These five gates are the "right moment" half —
 * and, exactly like `shouldRunAutoDebrief` before them, they are **pure**: facts
 * in, a decision out. No store, no `Date.now()`, no database, no side effects.
 * Everything impure (reading the stores, running the turn, remembering what
 * already fired) lives in `runLane.ts` / `useAgentTriggers.ts`.
 */
export type TriggerId =
  | "morning_brief" // first open of the day
  | "overrun" // running timer past 1.5x its estimate
  | "idle_drift" // open tasks, no timer, 45 min
  | "rollover" // new day with unfinished work behind
  | "evening_debrief";

/** Display order (Settings, defaults). Evaluation *priority* is a separate
 *  concern and lives in `registry.ts`. */
export const TRIGGER_IDS: readonly TriggerId[] = [
  "morning_brief",
  "rollover",
  "overrun",
  "idle_drift",
  "evening_debrief"
] as const;

export type TriggerDecision =
  | { fire: false; why: string }
  | {
      fire: true;
      /** The user turn the agent answers. The user never typed it, so it has to
       *  carry its own context — the gate knows the numbers, the model narrates. */
      prompt: string;
      /** Short human label for the thread and for any notification. */
      label: string;
      /** Identity of *this occasion*. Firing twice on one key is nagging. */
      dedupeKey: string;
      ceiling: PermissionLevel;
    };

/**
 * One task the timer is currently running, with the numbers the `overrun` gate
 * needs. Computed by the caller so the gate stays arithmetic-only.
 */
export type RunningTask = {
  taskId: string;
  title: string;
  elapsedMinutes: number;
  /** null when the task carries no estimate — nothing to overrun. */
  estimatedMinutes: number | null;
};

/**
 * Everything the five gates are allowed to look at. Assembled once per tick by
 * `useAgentTriggers` from the live stores; nothing here is a live reference, so
 * a decision is reproducible from a plain object in a test.
 */
export type TriggerContext = {
  now: Date;
  /** `YYYY-MM-DD` for `now`, in the user's local time. */
  today: string;
  /** Per-trigger switches from Settings. */
  enabled: Record<TriggerId, boolean>;
  /** A provider key is configured. Without one a triggered run can only fail. */
  hasKey: boolean;
  /** The assistant is mid-turn (or the user is typing at it) — never interrupt. */
  agentBusy: boolean;

  /** Unfinished tasks scheduled for today. */
  openTaskCount: number;
  /** Unfinished tasks whose due date is before today — "work left behind". */
  overdueTaskCount: number;
  /** Focus sessions recorded today; the debrief has nothing to say without them. */
  todayEntryCount: number;
  /** The running focus session, or null when no timer is going. */
  running: RunningTask | null;
  /** ISO timestamp of the last thing that happened (timeline event, message,
   *  rest). null on a day where nothing has happened yet. */
  lastActivityAt: string | null;
  /** `YYYY-MM-DD` the app last recorded activity on, from a previous run. */
  lastSeenDate: string | null;

  /** The existing auto-debrief settings, folded in rather than duplicated. */
  debrief: { enabled: boolean; time: string; alreadyGenerated: boolean };

  /** Dedupe keys already fired today (see `triggerLog.ts`). */
  firedKeys: readonly string[];
  /** How many agent-initiated runs already happened today. */
  firedToday: number;
  /** The daily cap on agent-initiated runs. Configurable; default 3. */
  dailyCap: number;
};

export type AgentTrigger = {
  id: TriggerId;
  evaluate(ctx: TriggerContext): TriggerDecision;
};

/** Minutes between two instants, floored at 0. Shared by several gates. */
export function minutesSince(iso: string | null, now: Date): number | null {
  if (!iso) return null;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return null;
  return Math.max(0, (now.getTime() - then) / 60_000);
}

/** `HH:mm` on the day of `reference`, or null when the value is malformed —
 *  a bad setting disables a schedule instead of firing at a surprise time. */
export function timeOfDayOn(time: string, reference: Date): Date | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  const result = new Date(reference);
  result.setHours(hours, minutes, 0, 0);
  return result;
}
