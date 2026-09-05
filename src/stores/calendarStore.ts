import { create } from "zustand";
import { calendarRepository } from "../db/calendarRepository";
import { googleClientFrom } from "../services/calendar/clientConfig";
import { hasGoogleClient, revokeToken, signInWithGoogle } from "../services/calendar/googleAuth";
import { syncAccount, syncAllAccounts, syncWindow } from "../services/calendar/syncService";
import type {
  Calendar,
  CalendarAccount,
  CalendarEventWithCalendar,
  CalendarSyncStatus
} from "../types";
import { createId } from "../utils/id";
import { useSettingsStore } from "./settingsStore";
import { useUiStore } from "./uiStore";

/**
 * The connected-calendar layer of the app.
 *
 * Kept apart from `taskStore` on purpose. Tasks are Yolo's own record and the
 * user's to change; calendar events are a read-only mirror of somewhere else,
 * refreshed on a timer and disposable. Merging the two stores would blur that
 * line and put a network dependency inside the store the whole app blocks on
 * at startup — the Today page must render instantly whether or not Google is
 * reachable.
 *
 * Everything in `events` covers the sync window (see `syncWindow`); views slice
 * it by day. A window of a few hundred events is small enough that keeping it
 * in memory beats querying per day.
 */

type CalendarState = {
  hydrated: boolean;
  accounts: CalendarAccount[];
  calendars: Calendar[];
  /** Every event in the sync window, from selected calendars, ordered by start. */
  events: CalendarEventWithCalendar[];
  status: CalendarSyncStatus;
  /** True while a browser sign-in is in flight. */
  connecting: boolean;
  /** Message from the last failed sync; cleared by the next success. */
  error: string | null;

  hydrate: () => Promise<void>;
  /** Reads the mirror back out of SQLite without touching the network. */
  reload: () => Promise<void>;
  connect: () => Promise<void>;
  disconnect: (accountId: string) => Promise<void>;
  sync: (options?: { silent?: boolean }) => Promise<void>;
  setCalendarSelected: (calendarRowId: string, selected: boolean) => Promise<void>;
};

export const useCalendarStore = create<CalendarState>((set, get) => ({
  hydrated: false,
  accounts: [],
  calendars: [],
  events: [],
  status: "idle",
  connecting: false,
  error: null,

  hydrate: async () => {
    await get().reload();
    set({ hydrated: true });
    // A stale mirror on screen is worse than a brief spinner, but not worth
    // blocking hydration on: refresh in the background if anything is connected.
    if (get().accounts.length > 0) {
      void get().sync({ silent: true });
    }
  },

  reload: async () => {
    try {
      const window = syncWindow();
      const [accounts, calendars, events] = await Promise.all([
        calendarRepository.listAccounts(),
        calendarRepository.listCalendars(),
        calendarRepository.listEventsInWindow(
          window.start.toISOString(),
          window.end.toISOString()
        )
      ]);
      set({
        accounts,
        calendars,
        events,
        // The stored error is the one the user should see after a restart.
        error: accounts.find((account) => account.last_error)?.last_error ?? null
      });
    } catch (error) {
      console.error("Failed to read the calendar mirror", error);
      set({ error: messageOf(error), status: "error" });
    }
  },

  connect: async () => {
    if (get().connecting) return;
    const client = googleClientFrom(useSettingsStore.getState().settings);
    if (!hasGoogleClient(client)) {
      useUiStore.getState().addToast({
        kind: "error",
        title: "No Google client configured",
        description: "Add an OAuth client id under Settings → Calendar, then connect."
      });
      return;
    }

    set({ connecting: true });
    try {
      const signIn = await signInWithGoogle(client);
      const account = await calendarRepository.upsertAccount({
        id: createId("cal"),
        email: signIn.email,
        accessToken: signIn.accessToken,
        refreshToken: signIn.refreshToken ?? "",
        expiresAt: signIn.expiresAt,
        scope: signIn.scope
      });

      set({ connecting: false });
      // First sync happens right away: an account with no events on screen
      // looks broken, however correct it is.
      const outcome = await syncAccount(account, client);
      await get().reload();

      useUiStore.getState().addToast(
        outcome.error
          ? {
              kind: "error",
              title: `Connected ${signIn.email}, but the first sync failed`,
              description: outcome.error
            }
          : {
              kind: "success",
              title: `${signIn.email} connected`,
              description: `${outcome.eventsSynced} events across ${outcome.calendarsSynced} ${
                outcome.calendarsSynced === 1 ? "calendar" : "calendars"
              }.`
            }
      );
    } catch (error) {
      set({ connecting: false });
      useUiStore.getState().addToast({
        kind: "error",
        title: "Could not connect Google Calendar",
        description: messageOf(error)
      });
    }
  },

  disconnect: async (accountId) => {
    const account = get().accounts.find((entry) => entry.id === accountId);
    if (!account) return;

    const confirmed = await useUiStore.getState().confirm({
      title: `Disconnect ${account.email}?`,
      message:
        "Yolo will hand the access back to Google and delete its copy of these calendars. Tasks you created from events stay.",
      confirmLabel: "Disconnect",
      danger: true
    });
    if (!confirmed) return;

    try {
      // Revoke first: forgetting the token locally without telling Google would
      // leave Yolo listed in the user's account with access it no longer uses.
      await revokeToken(account.refresh_token || account.access_token);
      await calendarRepository.deleteAccount(accountId);
      await get().reload();
      useUiStore.getState().addToast({ kind: "success", title: `${account.email} disconnected` });
    } catch (error) {
      useUiStore.getState().addToast({
        kind: "error",
        title: "Could not disconnect the account",
        description: messageOf(error)
      });
    }
  },

  sync: async (options = {}) => {
    if (get().status === "syncing") return;
    const accounts = get().accounts;
    if (accounts.length === 0) return;

    const client = googleClientFrom(useSettingsStore.getState().settings);
    set({ status: "syncing" });
    try {
      const outcomes = await syncAllAccounts(client);
      await get().reload();

      const failed = outcomes.filter((outcome) => outcome.error);
      set({ status: failed.length > 0 ? "error" : "idle" });

      if (failed.length > 0 && !options.silent) {
        useUiStore.getState().addToast({
          kind: "error",
          title: "Some calendars did not sync",
          description: failed.map((outcome) => `${outcome.email}: ${outcome.error}`).join("\n")
        });
      } else if (!options.silent) {
        const events = outcomes.reduce((sum, outcome) => sum + outcome.eventsSynced, 0);
        useUiStore.getState().addToast({
          kind: "success",
          title: "Calendars up to date",
          description: `${events} ${events === 1 ? "event" : "events"} in view.`
        });
      }
    } catch (error) {
      // `syncAllAccounts` reports per-account rather than throwing, so reaching
      // here means the mirror itself is unhappy.
      set({ status: "error", error: messageOf(error) });
      if (!options.silent) {
        useUiStore.getState().addToast({
          kind: "error",
          title: "Calendar sync failed",
          description: messageOf(error)
        });
      }
    }
  },

  setCalendarSelected: async (calendarRowId, selected) => {
    const previous = get().calendars;
    // Optimistic: ticking a calendar should feel like a checkbox, not a request.
    set({
      calendars: previous.map((calendar) =>
        calendar.id === calendarRowId ? { ...calendar, selected } : calendar
      )
    });

    try {
      await calendarRepository.setCalendarSelected(calendarRowId, selected);
      if (selected) {
        // Newly ticked calendars have no events mirrored yet.
        await get().sync({ silent: true });
      } else {
        await get().reload();
      }
    } catch (error) {
      set({ calendars: previous });
      useUiStore.getState().addToast({
        kind: "error",
        title: "Could not change that calendar",
        description: messageOf(error)
      });
    }
  }
}));

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
