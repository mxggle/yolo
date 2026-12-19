/**
 * When and how loudly a reminder is allowed to speak.
 *
 * Two failure modes bracket this file. Too quiet and the reminder never lands
 * — the old system's one-shot "missed start" that fired once into an unfocused
 * window and was never heard from again. Too loud and it gets muted wholesale,
 * which is the same outcome by a different route. The policy between them:
 *
 *   • Re-nudge on a **widening** interval, a bounded number of times, then stop
 *     talking and stay in the inbox. Persistent, not naggy.
 *   • Escalate the *channel* on the last unanswered nudge, not the frequency.
 *   • Never speak over quiet hours or over a focus session that is going well.
 */
import type { Reminder, ReminderChannel, ReminderKind } from "./types";
import { CHANNEL_RANK } from "./types";

/**
 * Minutes to wait before nudge N+1, indexed by how many nudges have happened.
 * The first alert is immediate; then 10, 20, 40 minutes. After the fourth the
 * reminder goes quiet — it stays in the inbox with its badge, but it stops
 * reaching outside the app on its own.
 */
export const NUDGE_BACKOFF_MINUTES = [10, 20, 40] as const;

/** Total alerts a single reminder may produce before it goes quiet. */
export const MAX_NUDGES = NUDGE_BACKOFF_MINUTES.length + 1;

/**
 * Minimum gap between two *dispatches* of any kind, so several reminders
 * coming due seconds apart cannot turn into a burst of banners.
 */
export const MIN_DISPATCH_GAP_MS = 60_000;

/** When this reminder may next alert, or `null` once it has gone quiet. */
export function nextAlertAt(reminder: Reminder): number | null {
  if (reminder.nudges === 0) {
    return Math.max(reminder.dueAt, reminder.createdAt);
  }
  const delay = NUDGE_BACKOFF_MINUTES[reminder.nudges - 1];
  if (delay === undefined) {
    return null;
  }
  return reminder.lastAlertedAt + delay * 60_000;
}

export function isDueForAlert(reminder: Reminder, nowMs: number): boolean {
  if (nowMs < reminder.holdUntil) {
    return false;
  }
  const at = nextAlertAt(reminder);
  return at !== null && nowMs >= at;
}

/** `HH:MM` → minutes past midnight; `null` when unparseable. */
function toMinutes(value: string): number | null {
  const [h, m] = value.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) {
    return null;
  }
  return h * 60 + m;
}

/**
 * Quiet hours, wrap-around aware: 22:00–08:00 is the normal shape and spans
 * midnight, so a plain `start <= t < end` comparison would never match.
 */
export function isWithinQuietHours(now: Date, start: string, end: string): boolean {
  const from = toMinutes(start);
  const to = toMinutes(end);
  if (from === null || to === null || from === to) {
    return false;
  }
  const minutes = now.getHours() * 60 + now.getMinutes();
  return from < to ? minutes >= from && minutes < to : minutes >= from || minutes < to;
}

export type ChannelContext = {
  now: Date;
  /** The user's per-kind choice. */
  channels: Record<ReminderKind, ReminderChannel>;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  /** Hold non-urgent reminders while a focus session is running. */
  focusGuard: boolean;
  /** The task currently being timed, if any. */
  activeTaskId: string | null;
  /** Upgrade the final unanswered nudge to a full-screen alert. */
  escalate: boolean;
};

/**
 * The channel this reminder actually gets, after the user's preference is
 * filtered through quiet hours, the focus guard, and the escalation rule.
 */
export function resolveChannel(reminder: Reminder, context: ChannelContext): ReminderChannel {
  let channel = context.channels[reminder.kind] ?? "banner";

  // Quiet hours mute everything. The reminder still lands in the inbox, so
  // nothing is lost — it just waits for a civil hour.
  if (
    context.quietHoursEnabled &&
    isWithinQuietHours(context.now, context.quietStart, context.quietEnd)
  ) {
    return "silent";
  }

  // Focus guard: while a session is running, a *different* task's reminder is
  // an interruption of exactly the thing the app exists to protect. Reminders
  // about the running task itself (planned end, overrun) are the opposite —
  // they are the session talking to you, so they pass.
  if (context.focusGuard && context.activeTaskId && reminder.taskId !== context.activeTaskId) {
    return "silent";
  }

  // Last chance before going quiet: if it has been ignored this long, say it
  // once in a way that cannot be missed.
  if (context.escalate && channel === "banner" && reminder.nudges >= MAX_NUDGES - 1) {
    channel = "alert";
  }

  return channel;
}

/** The loudest channel in a batch — a coalesced alert speaks at that level. */
export function loudestChannel(channels: ReminderChannel[]): ReminderChannel {
  return channels.reduce<ReminderChannel>(
    (loudest, channel) => (CHANNEL_RANK[channel] > CHANNEL_RANK[loudest] ? channel : loudest),
    "silent"
  );
}
