import { useEffect, useRef, useState } from "react";
import { dispatchReminders, openReminderInbox } from "../services/reminders/dispatch";
import {
  MIN_DISPATCH_GAP_MS,
  isDueForAlert,
  loudestChannel,
  resolveChannel
} from "../services/reminders/policy";
import { evaluateReminders } from "../services/reminders/rules";
import type { ReminderChannel } from "../services/reminders/types";
import { useReminderStore } from "../stores/reminderStore";
import { useSettingsStore } from "../stores/settingsStore";
import { useTaskStore } from "../stores/taskStore";
import { getLiveTaskSeconds } from "../stores/timerStore";
import { toDateKey } from "../utils/date";

/**
 * The reminder engine: evaluate the day's plan on a tick, keep the inbox in
 * step with it, and let *at most one* coalesced alert out per tick.
 *
 * All the judgement lives in `src/services/reminders/` — rules (what needs
 * attention), policy (when and how loudly), dispatch (getting it out). This
 * hook is the wiring: it owns the clock and the effect that runs them.
 */

const REMINDER_TICK_MS = 30_000;

function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function useTaskReminders() {
  const enableNotifications = useSettingsStore((state) => state.settings.enableNotifications);
  const reminderChannels = useSettingsStore((state) => state.settings.reminderChannels);
  const reminderEscalate = useSettingsStore((state) => state.settings.reminderEscalate);
  const reminderFocusGuard = useSettingsStore((state) => state.settings.reminderFocusGuard);
  const quietHoursEnabled = useSettingsStore((state) => state.settings.reminderQuietHoursEnabled);
  const quietStart = useSettingsStore((state) => state.settings.reminderQuietStart);
  const quietEnd = useSettingsStore((state) => state.settings.reminderQuietEnd);

  const initialized = useTaskStore((state) => state.initialized);
  const tasks = useTaskStore((state) => state.tasks);
  const activeEntry = useTaskStore((state) => state.activeEntry);
  const closedTaskDurations = useTaskStore((state) => state.closedTaskDurations);

  const [now, setNow] = useState(() => new Date());
  // Guards against a second dispatch while the first is still awaiting its
  // window/banner — two ticks can otherwise overlap on a slow show.
  const dispatchingRef = useRef(false);

  // Clicking a desktop banner should land the user *on* the reminder, not just
  // somewhere in the app. Registered once for the app's lifetime.
  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    let unregister: (() => void) | undefined;
    let cancelled = false;

    void (async () => {
      try {
        const { onAction } = await import("@tauri-apps/plugin-notification");
        const listener = await onAction(() => void openReminderInbox());
        if (cancelled) {
          void listener.unregister();
        } else {
          unregister = () => void listener.unregister();
        }
      } catch (error) {
        console.warn("Could not register notification click handler", error);
      }
    })();

    return () => {
      cancelled = true;
      unregister?.();
    };
  }, []);

  useEffect(() => {
    if (!enableNotifications || !initialized) {
      return;
    }
    setNow(new Date());
    const intervalId = window.setInterval(() => setNow(new Date()), REMINDER_TICK_MS);
    return () => window.clearInterval(intervalId);
  }, [enableNotifications, initialized]);

  // A JS interval is throttled or frozen once the window is hidden to the tray,
  // which is exactly when a reminder matters most. Rust emits a native
  // heartbeat that WebKit's throttling can't touch; it drives the same tick.
  useEffect(() => {
    if (!isTauriRuntime()) {
      return;
    }
    let unlisten: (() => void) | undefined;
    let cancelled = false;

    void (async () => {
      try {
        const { listen } = await import("@tauri-apps/api/event");
        const stop = await listen("reminders://tick", () => setNow(new Date()));
        if (cancelled) {
          stop();
        } else {
          unlisten = stop;
        }
      } catch (error) {
        console.warn("Could not subscribe to reminder heartbeat", error);
      }
    })();

    return () => {
      cancelled = true;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    if (!initialized) {
      return;
    }

    const store = useReminderStore.getState();

    // Reminders off: the inbox empties rather than quietly accumulating a
    // backlog that ambushes the user the moment they switch them back on.
    if (!enableNotifications) {
      if (store.reminders.length > 0) {
        store.dismissAll();
      }
      return;
    }

    const nowMs = now.getTime();
    const signals = evaluateReminders({
      now,
      todayKey: toDateKey(now),
      tasks,
      activeTaskId: activeEntry?.task_id ?? null,
      elapsedSeconds: (taskId) =>
        getLiveTaskSeconds(taskId, activeEntry, closedTaskDurations, now)
    });
    store.sync(signals, nowMs);

    const state = useReminderStore.getState();
    if (nowMs < state.mutedUntil || dispatchingRef.current) {
      return;
    }
    // Burst guard: reminders coming due seconds apart still speak once.
    if (nowMs - state.lastDispatchAt < MIN_DISPATCH_GAP_MS) {
      return;
    }

    const context = {
      now,
      channels: reminderChannels,
      quietHoursEnabled,
      quietStart,
      quietEnd,
      focusGuard: reminderFocusGuard,
      activeTaskId: activeEntry?.task_id ?? null,
      escalate: reminderEscalate
    };

    const due = state.reminders.filter((reminder) => isDueForAlert(reminder, nowMs));
    if (due.length === 0) {
      return;
    }

    const channels = due.map((reminder) => resolveChannel(reminder, context));
    const channel: ReminderChannel = loudestChannel(channels);

    // A silent batch still counts as delivered: the badge is its channel, and
    // marking it keeps the backoff honest instead of re-firing every 30s.
    if (channel === "silent") {
      const ids = due.map((reminder) => reminder.id);
      state.noteAlert(ids, nowMs, []);
      return;
    }

    // Only the reminders that earned a voice go into the coalesced message;
    // the silent ones are still marked so they follow the same ladder.
    const audible = due.filter((_, index) => channels[index] !== "silent");
    const silent = due.filter((_, index) => channels[index] === "silent");

    dispatchingRef.current = true;
    void dispatchReminders(audible, channel)
      .then(({ alertedIds }) => {
        useReminderStore
          .getState()
          .noteAlert(
            [...alertedIds, ...silent.map((reminder) => reminder.id)],
            Date.now(),
            alertedIds
          );
      })
      .finally(() => {
        dispatchingRef.current = false;
      });
  }, [
    activeEntry,
    closedTaskDurations,
    enableNotifications,
    initialized,
    now,
    quietEnd,
    quietHoursEnabled,
    quietStart,
    reminderChannels,
    reminderEscalate,
    reminderFocusGuard,
    tasks
  ]);
}
