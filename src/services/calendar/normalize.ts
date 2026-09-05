import type { Calendar, CalendarEvent, CalendarResponse } from "../../types";
import { calendarRowId, eventRowId } from "../../db/calendarRepository";

/**
 * Turning Google's wire shapes into Yolo's rows.
 *
 * Everything here is pure and total: a field Google renames, drops, or sends in
 * an unexpected type costs that one detail, never the sync. A calendar with a
 * malformed event should still show its other twelve.
 *
 * The one piece of real logic is time. Google models a timed event as an
 * instant pair and an all-day event as a *date* pair with an exclusive end
 * ("2026-09-05" → "2026-09-06" is one day). Both are stored here as ISO
 * instants — all-day events as the local midnights they span — so the day and
 * week views lay every event out with one code path and only branch on
 * `all_day` for presentation.
 */

/** Google's standard event palette (`colorId` 1–11). Stable and documented. */
const EVENT_COLORS: Record<string, string> = {
  "1": "#7986cb", // Lavender
  "2": "#33b679", // Sage
  "3": "#8e24aa", // Grape
  "4": "#e67c73", // Flamingo
  "5": "#f6bf26", // Banana
  "6": "#f4511e", // Tangerine
  "7": "#039be5", // Peacock
  "8": "#616161", // Graphite
  "9": "#3f51b5", // Blueberry
  "10": "#0b8043", // Basil
  "11": "#d50000" // Tomato
};

/** Video-call links Yolo recognises in a location or description field. */
const MEETING_URL_PATTERN =
  /https?:\/\/(?:[\w-]+\.)*(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com|whereby\.com|meet\.jit\.si|webex\.com|around\.co|discord\.gg)\/\S+/i;

const RESPONSES: CalendarResponse[] = ["accepted", "declined", "tentative", "needsAction"];

// ── Wire shapes ───────────────────────────────────────────────────────────────
// Deliberately loose: every field is optional and every reader is defensive, so
// the parser never assumes more than the API promises.

export type GoogleCalendarListEntry = {
  id?: unknown;
  summary?: unknown;
  summaryOverride?: unknown;
  description?: unknown;
  timeZone?: unknown;
  backgroundColor?: unknown;
  primary?: unknown;
  selected?: unknown;
  accessRole?: unknown;
  deleted?: unknown;
};

export type GoogleEvent = {
  id?: unknown;
  status?: unknown;
  summary?: unknown;
  description?: unknown;
  location?: unknown;
  htmlLink?: unknown;
  hangoutLink?: unknown;
  colorId?: unknown;
  start?: { date?: unknown; dateTime?: unknown } | null;
  end?: { date?: unknown; dateTime?: unknown } | null;
  organizer?: { email?: unknown; displayName?: unknown; self?: unknown } | null;
  attendees?: unknown;
  conferenceData?: { entryPoints?: unknown } | null;
};

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

// ── Calendars ─────────────────────────────────────────────────────────────────

/**
 * One entry from `calendarList`. Returns `null` for entries with no usable id —
 * there is nothing to key events off.
 *
 * `selected` seeds from Google's own flag (what is ticked in Google Calendar's
 * sidebar), which is only ever a *starting* value: the repository preserves the
 * user's choice on every later sync.
 */
export function normalizeCalendar(
  accountId: string,
  entry: GoogleCalendarListEntry
): Omit<Calendar, "created_at" | "updated_at"> | null {
  const calendarId = text(entry.id);
  if (!calendarId) return null;

  return {
    id: calendarRowId(accountId, calendarId),
    account_id: accountId,
    calendar_id: calendarId,
    // `summaryOverride` is the name the user gave a shared calendar; it wins
    // over the owner's name, exactly as it does in Google Calendar.
    summary: text(entry.summaryOverride) ?? text(entry.summary) ?? calendarId,
    description: text(entry.description),
    time_zone: text(entry.timeZone),
    color: text(entry.backgroundColor),
    is_primary: entry.primary === true,
    access_role: text(entry.accessRole),
    selected: entry.selected === true || entry.primary === true
  };
}

// ── Events ────────────────────────────────────────────────────────────────────

/**
 * One expanded occurrence. Returns `null` when the event has no id or no
 * resolvable time range — an event Yolo cannot place on a timeline is not one
 * it can usefully show.
 */
export function normalizeEvent(
  event: GoogleEvent,
  context: { accountId: string; calendarRowId: string; accountEmail: string }
): Omit<CalendarEvent, "created_at" | "updated_at"> | null {
  const eventId = text(event.id);
  if (!eventId) return null;

  const range = eventRange(event);
  if (!range) return null;

  const attendees = Array.isArray(event.attendees) ? event.attendees : [];

  return {
    id: eventRowId(context.calendarRowId, eventId),
    calendar_row_id: context.calendarRowId,
    account_id: context.accountId,
    event_id: eventId,
    // Google leaves `summary` off events with no title; the UI should not have
    // to invent a label for that case.
    title: text(event.summary) ?? "(no title)",
    description: text(event.description),
    location: text(event.location),
    start_at: range.startAt,
    end_at: range.endAt,
    all_day: range.allDay,
    status: text(event.status),
    html_link: text(event.htmlLink),
    meeting_url: readMeetingUrl(event),
    organizer: readOrganizer(event),
    attendee_count: attendees.length,
    self_response: readSelfResponse(event, context.accountEmail),
    color: readEventColor(event)
  };
}

/**
 * The event's span as ISO instants.
 *
 * All-day events arrive as `date` strings with an exclusive end; they are
 * anchored to local midnight so "today" means the user's today, not UTC's. A
 * zero-length or backwards range is widened to a minute so it still has a
 * clickable presence on the timeline instead of collapsing to nothing.
 */
export function eventRange(
  event: GoogleEvent
): { startAt: string; endAt: string; allDay: boolean } | null {
  const startDate = text(event.start?.date);
  const endDate = text(event.end?.date);
  if (startDate) {
    const start = localMidnight(startDate);
    // A malformed or missing end still yields a single day rather than nothing.
    const end = endDate ? localMidnight(endDate) : null;
    if (!start) return null;
    const resolvedEnd = end && end.getTime() > start.getTime() ? end : addDays(start, 1);
    return { startAt: start.toISOString(), endAt: resolvedEnd.toISOString(), allDay: true };
  }

  const start = instant(event.start?.dateTime);
  if (!start) return null;
  const end = instant(event.end?.dateTime);
  const resolvedEnd =
    end && end.getTime() > start.getTime() ? end : new Date(start.getTime() + 60_000);
  return { startAt: start.toISOString(), endAt: resolvedEnd.toISOString(), allDay: false };
}

function instant(value: unknown): Date | null {
  const raw = text(value);
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** `YYYY-MM-DD` at the local day boundary. */
function localMidnight(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const [, year, month, day] = match;
  const date = new Date(Number(year), Number(month) - 1, Number(day), 0, 0, 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/**
 * Where to actually join the meeting. Google's own field wins, then a
 * conference entry point, then a link written into the location or notes —
 * which is how every non-Google conferencing tool ends up on an invite.
 */
export function readMeetingUrl(event: GoogleEvent): string | null {
  const hangout = text(event.hangoutLink);
  if (hangout) return hangout;

  const entryPoints = Array.isArray(event.conferenceData?.entryPoints)
    ? event.conferenceData?.entryPoints
    : [];
  for (const entry of entryPoints ?? []) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as { entryPointType?: unknown; uri?: unknown };
    const uri = text(record.uri);
    if (record.entryPointType === "video" && uri) return uri;
  }

  for (const field of [event.location, event.description]) {
    const raw = text(field);
    const match = raw ? MEETING_URL_PATTERN.exec(raw) : null;
    // Trailing punctuation from prose ("join at <url>.") is not part of the URL.
    if (match) return match[0].replace(/[),.;'"<>]+$/, "");
  }

  return null;
}

function readOrganizer(event: GoogleEvent): string | null {
  const organizer = event.organizer;
  if (!organizer) return null;
  return text(organizer.displayName) ?? text(organizer.email);
}

function readEventColor(event: GoogleEvent): string | null {
  const colorId = text(event.colorId);
  return colorId ? EVENT_COLORS[colorId] ?? null : null;
}

/**
 * How the signed-in user answered.
 *
 * Google marks the user's own attendee row with `self`, but omits it on events
 * fetched through some shared views — so the address is the fallback match. An
 * event with no attendee list is not an invitation at all: the user put it in
 * their own calendar, which counts as accepted.
 */
export function readSelfResponse(event: GoogleEvent, accountEmail: string): CalendarResponse | null {
  const attendees = Array.isArray(event.attendees) ? event.attendees : [];
  if (attendees.length === 0) return "accepted";

  const email = accountEmail.trim().toLowerCase();
  for (const attendee of attendees) {
    if (typeof attendee !== "object" || attendee === null) continue;
    const record = attendee as { self?: unknown; email?: unknown; responseStatus?: unknown };
    const matches =
      record.self === true ||
      (typeof record.email === "string" && record.email.toLowerCase() === email);
    if (!matches) continue;
    const status = text(record.responseStatus);
    return RESPONSES.includes(status as CalendarResponse)
      ? (status as CalendarResponse)
      : "needsAction";
  }

  // Invited, but the user is not on the list we can see (a room booking, a
  // group invite). Treat it as a commitment rather than hiding it.
  return "accepted";
}
