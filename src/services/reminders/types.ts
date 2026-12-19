/**
 * The reminder model.
 *
 * A reminder is a **state, not an event**. It is created when a task first
 * needs attention, it survives being ignored (and a relaunch), and it only
 * leaves when it is resolved — acted on, snoozed, or explicitly dismissed.
 * That is the difference between this and the toast it replaces: a toast that
 * expires after twenty seconds while nobody is at the machine is a reminder
 * that never happened.
 *
 * Every surface — the inbox, the single alert card, the OS banner, the
 * full-screen takeover — renders the same `Reminder`. None of them own state.
 */

/**
 * What a reminder is about. Deliberately few: one task can hold at most one
 * reminder per kind, and `start` covers both "it's time" and "you're late",
 * escalating in copy rather than spawning a second reminder.
 */
export type ReminderKind = "start" | "planned-end" | "overrun";

/**
 * How far out of the app a reminder is allowed to reach.
 * - `silent`  — inbox + tray badge only. Nothing pops.
 * - `banner`  — OS notification, plus the in-app alert card when Yolo is up.
 * - `alert`   — full-screen takeover. The last resort, not the default.
 */
export type ReminderChannel = "silent" | "banner" | "alert";

/** Rank used to pick one channel for a coalesced batch: the loudest wins. */
export const CHANNEL_RANK: Record<ReminderChannel, number> = {
  silent: 0,
  banner: 1,
  alert: 2
};

/**
 * What the rules produce on each tick: the *condition*, with no memory of how
 * often it has been shown. `remindersStore.sync` folds these into the durable
 * reminders, which is where nudge counts and snoozes live.
 */
export type ReminderSignal = {
  /** `${dateKey}:${taskId}:${kind}` — stable, so a re-evaluation matches. */
  id: string;
  kind: ReminderKind;
  taskId: string;
  dateKey: string;
  /** Headline, e.g. "Ready to start". Never contains the task title. */
  title: string;
  /** One line of detail. Re-derived every tick, so "12 min late" stays true. */
  body: string;
  /** The task title, kept separate so surfaces can style it. */
  taskTitle: string;
  /** When the underlying condition became true. */
  dueAt: number;
};

export type Reminder = ReminderSignal & {
  /** When this reminder entered the inbox. */
  createdAt: number;
  /** Last time it actually alerted (banner/alert). 0 = never alerted yet. */
  lastAlertedAt: number;
  /** How many times it has alerted. Drives the backoff and the escalation. */
  nudges: number;
  /**
   * When it last alerted *audibly*. A reminder held to `silent` — by quiet
   * hours or the focus guard — still counts a nudge (so its backoff stays
   * honest) but must not raise the corner card either: "don't interrupt" has
   * to mean the in-app surface too, or the guard only moves the interruption.
   * 0 = it has never popped.
   */
  poppedAt: number;
  /** Held until this epoch ms — snooze, quiet hours, or the focus guard. */
  holdUntil: number;
  /** The user has laid eyes on it (opened the inbox / saw the alert card). */
  seen: boolean;
};
