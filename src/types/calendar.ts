/**
 * Connected calendars, and the events Yolo mirrors from them.
 *
 * Yolo reads calendars; it never writes to them. That is a deliberate product
 * line, not a temporary gap: the calendar is where *commitments to other
 * people* live, and Yolo's job is to show you what those commitments do to
 * your day — not to become a second place your schedule can drift out of sync.
 * An event turns into work here by becoming a task (`taskFromEvent`), which is
 * Yolo's own record and yours to change.
 *
 * The shapes below are storage-facing (snake_case, mirroring the SQLite rows)
 * for the same reason `Task` is: repositories hand rows straight to the UI.
 */

/** Providers we can mirror. Persisted, so this list is append-only. */
export type CalendarProvider = "google";

/**
 * A connected calendar account. One row per Google account, so a user with a
 * work and a personal account gets both, side by side.
 *
 * `access_token` / `refresh_token` are stored the same way the AI provider
 * credentials are — in the app's own SQLite file. The access token is
 * short-lived and re-minted from the refresh token; disconnecting revokes the
 * grant with Google and deletes the row.
 */
export type CalendarAccount = {
  id: string;
  provider: CalendarProvider;
  /** The signed-in address, read out of the id token. Labels the account. */
  email: string;
  access_token: string;
  refresh_token: string;
  /** Epoch milliseconds at which `access_token` stops being accepted. */
  expires_at: number | null;
  /** The scopes the grant actually carries, as returned by the token endpoint. */
  scope: string | null;
  /** ISO timestamp of the last successful sync; null until the first one. */
  last_synced_at: string | null;
  /** Message from the last failed sync, cleared by the next success. */
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * One calendar inside an account (the account's own, plus every shared or
 * subscribed calendar it can see).
 *
 * `selected` is Yolo's own choice, not Google's: a user typically wants two of
 * their fourteen calendars on screen. It starts from Google's `selected` flag,
 * which mirrors what is ticked in Google Calendar's own sidebar, and is theirs
 * to change afterwards.
 */
export type Calendar = {
  /** `${account_id}:${calendar_id}` — stable across syncs. */
  id: string;
  account_id: string;
  /** The provider's id for this calendar (an address for Google). */
  calendar_id: string;
  summary: string;
  description: string | null;
  time_zone: string | null;
  /** Hex color from the provider, used as the event accent. */
  color: string | null;
  /** The account's own primary calendar. */
  is_primary: boolean;
  /** `owner` | `writer` | `reader` | `freeBusyReader`. */
  access_role: string | null;
  /** Show this calendar's events in Yolo. */
  selected: boolean;
  created_at: string;
  updated_at: string;
};

/** How the signed-in user answered an invitation. */
export type CalendarResponse = "accepted" | "declined" | "tentative" | "needsAction";

/**
 * A single occurrence on the timeline. Recurring events are expanded by the
 * provider (`singleEvents=true`), so every row here is one concrete block of
 * time — nothing in Yolo has to understand RRULEs.
 *
 * `start_at` / `end_at` are always ISO instants. All-day events are stored as
 * the local midnight boundaries of the days they cover, so a day view can lay
 * them out without a second code path; `all_day` says to render them as a
 * banner rather than a block.
 */
export type CalendarEvent = {
  /** `${calendar row id}:${event_id}` — stable across syncs. */
  id: string;
  calendar_row_id: string;
  account_id: string;
  /** The provider's event id. */
  event_id: string;
  title: string;
  description: string | null;
  location: string | null;
  start_at: string;
  end_at: string;
  all_day: boolean;
  /** `confirmed` | `tentative` | `cancelled`. */
  status: string | null;
  /** Where to open the event in the provider's own UI. */
  html_link: string | null;
  /** Meet / Zoom / Teams link pulled out of the event, when there is one. */
  meeting_url: string | null;
  organizer: string | null;
  /** How many people were invited, including the user. 0 when solo. */
  attendee_count: number;
  self_response: CalendarResponse | null;
  /** Per-event color override; falls back to the calendar's color. */
  color: string | null;
  created_at: string;
  updated_at: string;
};

/** An event joined to the calendar it belongs to — what the UI actually renders. */
export type CalendarEventWithCalendar = CalendarEvent & {
  calendar_summary: string;
  calendar_color: string | null;
  account_email: string;
};

/** Where a sync got to, for the status line in settings and the Calendar page. */
export type CalendarSyncStatus = "idle" | "syncing" | "error";
