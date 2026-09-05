import { useEffect } from "react";
import { useCalendarStore } from "../stores/calendarStore";

/**
 * Keeps the calendar mirror fresh while the app is open.
 *
 * Two triggers, for two different kinds of staleness:
 *
 * - A slow heartbeat, because a meeting can be moved while you are looking at
 *   the day. Five minutes is well under the interval at which anyone notices a
 *   calendar is behind, and far above anything Google would consider chatty.
 * - Returning to the window, because the interesting gap is the one that opens
 *   while Yolo is in the background — someone accepts, reschedules or cancels,
 *   and you switch back expecting to see it. `MIN_FOCUS_GAP_MS` keeps
 *   alt-tabbing between two windows from turning into a request per switch.
 *
 * Syncs are silent: this is background maintenance, and a toast on every
 * heartbeat would be noise. Failures are still recorded on the account and
 * surfaced where the user can act on them (Settings → Calendar).
 */

const HEARTBEAT_MS = 5 * 60_000;
const MIN_FOCUS_GAP_MS = 60_000;

export function useCalendarSync(): void {
  const hydrated = useCalendarStore((state) => state.hydrated);
  const connected = useCalendarStore((state) => state.accounts.length > 0);

  useEffect(() => {
    if (!hydrated || !connected) return;

    let lastSyncAt = Date.now();
    function sync() {
      lastSyncAt = Date.now();
      void useCalendarStore.getState().sync({ silent: true });
    }

    const intervalId = window.setInterval(sync, HEARTBEAT_MS);

    function onFocus() {
      if (document.visibilityState === "hidden") return;
      if (Date.now() - lastSyncAt < MIN_FOCUS_GAP_MS) return;
      sync();
    }

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [hydrated, connected]);
}
