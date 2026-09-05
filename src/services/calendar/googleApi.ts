import type { GoogleCalendarListEntry, GoogleEvent } from "./normalize";

/**
 * The two Google Calendar reads Yolo makes, and nothing else.
 *
 * Both are paged and both are read-only. The access token is passed in rather
 * than looked up here, so this module has no idea where credentials live and
 * stays trivially testable; refreshing an expired token is the sync layer's job
 * (see `AuthorizationExpired`).
 */

const API_ROOT = "https://www.googleapis.com/calendar/v3";

/** Google's per-page ceiling for both endpoints. */
const PAGE_SIZE = 250;

/** A guard against a pathological account paging forever. */
const MAX_PAGES = 20;

/**
 * The token was rejected. Thrown separately from ordinary failures because it
 * is the one error with an automatic remedy: refresh and try once more.
 */
export class AuthorizationExpired extends Error {
  constructor(message = "Google rejected the access token") {
    super(message);
    this.name = "AuthorizationExpired";
  }
}

/** Every calendar the account can see, including shared and subscribed ones. */
export async function fetchCalendarList(accessToken: string): Promise<GoogleCalendarListEntry[]> {
  return fetchAllPages<GoogleCalendarListEntry>(accessToken, `${API_ROOT}/users/me/calendarList`, {
    maxResults: String(PAGE_SIZE),
    // A calendar the user can only see free/busy for has no titles to show, so
    // there is nothing worth mirroring from it.
    minAccessRole: "reader",
    showDeleted: "false",
    showHidden: "false"
  });
}

/**
 * Every occurrence in one calendar between two instants.
 *
 * `singleEvents=true` is what makes recurrence Google's problem instead of
 * ours: a weekly stand-up comes back as one row per week, already expanded and
 * with per-occurrence overrides applied. Nothing downstream parses an RRULE.
 */
export async function fetchEvents(
  accessToken: string,
  calendarId: string,
  window: { timeMin: string; timeMax: string }
): Promise<GoogleEvent[]> {
  return fetchAllPages<GoogleEvent>(
    accessToken,
    `${API_ROOT}/calendars/${encodeURIComponent(calendarId)}/events`,
    {
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: String(PAGE_SIZE),
      showDeleted: "false",
      timeMin: window.timeMin,
      timeMax: window.timeMax
    }
  );
}

async function fetchAllPages<T>(
  accessToken: string,
  endpoint: string,
  params: Record<string, string>
): Promise<T[]> {
  const items: T[] = [];
  let pageToken: string | null = null;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const url = new URL(endpoint);
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    const payload = await getJson(accessToken, url.toString());
    const pageItems = Array.isArray(payload.items) ? payload.items : [];
    items.push(...(pageItems as T[]));

    pageToken = typeof payload.nextPageToken === "string" ? payload.nextPageToken : null;
    if (!pageToken) break;
  }

  return items;
}

async function getJson(accessToken: string, url: string): Promise<Record<string, unknown>> {
  // Through the Tauri HTTP plugin, like every other outbound call: no browser
  // origin, so no CORS refusal.
  const { fetch } = await import("@tauri-apps/plugin-http");

  const response = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" }
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // Non-JSON body; the status below carries the useful error.
  }

  if (response.status === 401) {
    throw new AuthorizationExpired(readMessage(payload) ?? undefined);
  }
  if (!response.ok) {
    throw new Error(readMessage(payload) ?? `Google Calendar returned HTTP ${response.status}`);
  }

  return (payload ?? {}) as Record<string, unknown>;
}

/** Digs the human-readable half out of Google's error envelope. */
function readMessage(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const error = (payload as { error?: unknown }).error;
  if (typeof error === "string") return error;
  if (typeof error === "object" && error !== null) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.length > 0) return message;
  }
  return null;
}
