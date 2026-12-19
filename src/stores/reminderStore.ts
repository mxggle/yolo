import { create } from "zustand";
import type { Reminder, ReminderSignal } from "../services/reminders/types";
import { toDateKey } from "../utils/date";

/**
 * The reminder inbox — the single home for everything that needs attention.
 *
 * This store is the reason the bottom-right pile is gone. Reminders used to be
 * toasts: transient, capped at four, silently dropped when the fifth arrived,
 * and gone after twenty seconds whether or not anyone was at the machine. Here
 * they are durable records that outlive being ignored, a reload, and a relaunch
 * — surfaces read from this list, and at most one of them is ever "popped".
 */

const STORAGE_KEY = "fl:reminders";

type PersistedShape = {
  dateKey: string;
  reminders: Reminder[];
  /** A blanket hold ("pause reminders for an hour"), as epoch ms. */
  mutedUntil: number;
};

function readPersisted(): PersistedShape {
  const empty: PersistedShape = { dateKey: toDateKey(), reminders: [], mutedUntil: 0 };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<PersistedShape>;
    // Reminders are keyed to a day's plan; yesterday's are noise, not history.
    if (parsed.dateKey !== empty.dateKey || !Array.isArray(parsed.reminders)) {
      return { ...empty, mutedUntil: Number(parsed.mutedUntil) || 0 };
    }
    return {
      dateKey: empty.dateKey,
      reminders: parsed.reminders,
      mutedUntil: Number(parsed.mutedUntil) || 0
    };
  } catch {
    return empty;
  }
}

function persist(state: Pick<ReminderState, "reminders" | "mutedUntil">): void {
  try {
    const payload: PersistedShape = {
      dateKey: toDateKey(),
      reminders: state.reminders,
      mutedUntil: state.mutedUntil
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // A full or unavailable localStorage costs us persistence across a
    // relaunch, nothing more — the in-memory inbox still works.
  }
}

type ReminderState = {
  reminders: Reminder[];
  /** Everything is held until this epoch ms (tray "pause", "snooze all"). */
  mutedUntil: number;
  /** Whether the inbox popover is open. Opening it marks everything seen. */
  inboxOpen: boolean;
  /** Last time *any* alert was dispatched, for the burst guard. */
  lastDispatchAt: number;
  /** Reminder the user arrived at from a banner click — scrolled to + ringed. */
  focusedReminderId: string | null;

  /**
   * Fold this tick's conditions into the inbox: add what is new, refresh the
   * wording of what persists, drop what no longer holds. Returns nothing; read
   * `reminders` for the result.
   */
  sync: (signals: ReminderSignal[], nowMs: number) => void;
  /**
   * Record that these reminders just alerted. `poppedIds` are the subset that
   * actually spoke — the rest advance their backoff silently.
   */
  noteAlert: (ids: string[], nowMs: number, poppedIds?: string[]) => void;
  /** Remove one reminder — it was acted on, or explicitly dismissed. */
  resolve: (id: string) => void;
  /** Hold one reminder for N minutes; it stays in the inbox, greyed. */
  snooze: (id: string, minutes: number) => void;
  /** Hold every current and future reminder for N minutes. */
  muteFor: (minutes: number) => void;
  clearMute: () => void;
  dismissAll: () => void;
  markAllSeen: () => void;
  setInboxOpen: (open: boolean) => void;
  focusReminder: (id: string | null) => void;
};

const initial = readPersisted();

export const useReminderStore = create<ReminderState>((set, get) => ({
  reminders: initial.reminders,
  mutedUntil: initial.mutedUntil,
  inboxOpen: false,
  lastDispatchAt: 0,
  focusedReminderId: null,

  sync: (signals, nowMs) => {
    const previous = get().reminders;
    const byId = new Map(previous.map((reminder) => [reminder.id, reminder]));
    let changed = previous.length !== signals.length;

    const next = signals.map((signal) => {
      const existing = byId.get(signal.id);
      if (!existing) {
        changed = true;
        return {
          ...signal,
          createdAt: nowMs,
          lastAlertedAt: 0,
          nudges: 0,
          poppedAt: 0,
          holdUntil: 0,
          seen: false
        } satisfies Reminder;
      }
      // The condition still holds: keep the bookkeeping, refresh the copy so
      // "12 min late" doesn't freeze at the value it had when it first fired.
      if (existing.title !== signal.title || existing.body !== signal.body) {
        changed = true;
        return { ...existing, title: signal.title, body: signal.body };
      }
      return existing;
    });

    if (!changed) {
      return;
    }
    set({ reminders: next });
    persist({ reminders: next, mutedUntil: get().mutedUntil });
  },

  noteAlert: (ids, nowMs, poppedIds = ids) => {
    const marked = new Set(ids);
    const popped = new Set(poppedIds);
    const next = get().reminders.map((reminder) =>
      marked.has(reminder.id)
        ? {
            ...reminder,
            lastAlertedAt: nowMs,
            nudges: reminder.nudges + 1,
            poppedAt: popped.has(reminder.id) ? nowMs : reminder.poppedAt
          }
        : reminder
    );
    set({ reminders: next, lastDispatchAt: nowMs });
    persist({ reminders: next, mutedUntil: get().mutedUntil });
  },

  resolve: (id) => {
    const next = get().reminders.filter((reminder) => reminder.id !== id);
    set((state) => ({
      reminders: next,
      focusedReminderId: state.focusedReminderId === id ? null : state.focusedReminderId
    }));
    persist({ reminders: next, mutedUntil: get().mutedUntil });
  },

  snooze: (id, minutes) => {
    const until = Date.now() + minutes * 60_000;
    const next = get().reminders.map((reminder) =>
      reminder.id === id
        ? // Reset the nudge count: a snooze is an answer, so the reminder gets
          // its full escalation ladder again from the moment it comes back
          // rather than resuming one step from silence.
          { ...reminder, holdUntil: until, nudges: 0, lastAlertedAt: 0, poppedAt: 0, seen: true }
        : reminder
    );
    set({ reminders: next });
    persist({ reminders: next, mutedUntil: get().mutedUntil });
  },

  muteFor: (minutes) => {
    const mutedUntil = Date.now() + minutes * 60_000;
    set({ mutedUntil });
    persist({ reminders: get().reminders, mutedUntil });
  },

  clearMute: () => {
    set({ mutedUntil: 0 });
    persist({ reminders: get().reminders, mutedUntil: 0 });
  },

  dismissAll: () => {
    set({ reminders: [], focusedReminderId: null });
    persist({ reminders: [], mutedUntil: get().mutedUntil });
  },

  markAllSeen: () => {
    const previous = get().reminders;
    if (previous.every((reminder) => reminder.seen)) {
      return;
    }
    const next = previous.map((reminder) => ({ ...reminder, seen: true }));
    set({ reminders: next });
    persist({ reminders: next, mutedUntil: get().mutedUntil });
  },

  setInboxOpen: (open) => {
    set({ inboxOpen: open });
    if (open) {
      get().markAllSeen();
    }
  },

  focusReminder: (id) => set({ focusedReminderId: id })
}));

/**
 * Reminders that are actually waiting on the user right now — what the badge
 * counts. A snoozed one is a decision already made, and a blanket pause means
 * none of them are asking; counting either would punish having answered.
 */
export function activeReminders(
  reminders: Reminder[],
  mutedUntil: number,
  nowMs = Date.now()
): Reminder[] {
  if (nowMs < mutedUntil) {
    return [];
  }
  return reminders.filter((reminder) => nowMs >= reminder.holdUntil);
}
