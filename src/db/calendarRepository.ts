import { getDatabase } from "./client";
import type {
  Calendar,
  CalendarAccount,
  CalendarEvent,
  CalendarEventWithCalendar,
  CalendarResponse
} from "../types";

/**
 * Storage for the read-only calendar mirror.
 *
 * The mirror is disposable by design: every row can be rebuilt by syncing
 * again. That is what lets `replaceEventWindow` swap a whole time range in one
 * go instead of diffing individual events — no sync tokens, no tombstones, and
 * an event deleted in Google simply stops coming back.
 *
 * SQLite has no boolean, so the `INTEGER` columns are mapped at this boundary;
 * nothing above the repository should ever see a 0/1.
 */

type AccountRow = Omit<CalendarAccount, "provider"> & { provider: string };
type CalendarRow = Omit<Calendar, "is_primary" | "selected"> & {
  is_primary: number;
  selected: number;
};
type EventRow = Omit<CalendarEvent, "all_day" | "self_response"> & {
  all_day: number;
  self_response: string | null;
};
type EventJoinRow = EventRow & {
  calendar_summary: string;
  calendar_color: string | null;
  account_email: string;
};

const RESPONSES: CalendarResponse[] = ["accepted", "declined", "tentative", "needsAction"];

function toResponse(value: string | null): CalendarResponse | null {
  return RESPONSES.includes(value as CalendarResponse) ? (value as CalendarResponse) : null;
}

function toAccount(row: AccountRow): CalendarAccount {
  return { ...row, provider: "google" };
}

function toCalendar(row: CalendarRow): Calendar {
  return { ...row, is_primary: row.is_primary === 1, selected: row.selected === 1 };
}

function toEvent<T extends EventRow>(row: T) {
  return {
    ...row,
    all_day: row.all_day === 1,
    self_response: toResponse(row.self_response)
  };
}

/** Row id for a calendar, stable across syncs so `selected` survives them. */
export function calendarRowId(accountId: string, calendarId: string): string {
  return `${accountId}:${calendarId}`;
}

/** Row id for an event occurrence, stable across syncs. */
export function eventRowId(calendarRowIdValue: string, eventId: string): string {
  return `${calendarRowIdValue}:${eventId}`;
}

const ACCOUNT_COLUMNS = `id, provider, email, access_token, refresh_token, expires_at, scope,
  last_synced_at, last_error, created_at, updated_at`;

const CALENDAR_COLUMNS = `id, account_id, calendar_id, summary, description, time_zone, color,
  is_primary, access_role, selected, created_at, updated_at`;

const EVENT_COLUMNS = `id, calendar_row_id, account_id, event_id, title, description, location,
  start_at, end_at, all_day, status, html_link, meeting_url, organizer, attendee_count,
  self_response, color, created_at, updated_at`;

/** The same columns, aliased for the join in `listEventsInWindow`. */
const EVENT_COLUMNS_QUALIFIED = EVENT_COLUMNS.split(",")
  .map((column) => `e.${column.trim()}`)
  .join(", ");

export const calendarRepository = {
  // ── Accounts ──────────────────────────────────────────────────────────────

  async listAccounts(): Promise<CalendarAccount[]> {
    const db = await getDatabase();
    const rows = await db.select<AccountRow[]>(
      `SELECT ${ACCOUNT_COLUMNS} FROM calendar_accounts ORDER BY created_at ASC`
    );
    return rows.map(toAccount);
  },

  async getAccount(id: string): Promise<CalendarAccount | null> {
    const db = await getDatabase();
    const rows = await db.select<AccountRow[]>(
      `SELECT ${ACCOUNT_COLUMNS} FROM calendar_accounts WHERE id = $1 LIMIT 1`,
      [id]
    );
    return rows[0] ? toAccount(rows[0]) : null;
  },

  /**
   * Files a fresh sign-in. Signing in again with the same address updates the
   * existing row rather than adding a second one, so re-authorising after a
   * revoked grant keeps the calendars the user had already picked.
   *
   * Google only returns a refresh token on the first consent for a client, so
   * an empty one here means "keep what we have" rather than "clear it".
   */
  async upsertAccount(input: {
    id: string;
    email: string;
    accessToken: string;
    refreshToken: string;
    expiresAt: number | null;
    scope: string | null;
  }): Promise<CalendarAccount> {
    const db = await getDatabase();
    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO calendar_accounts (
         id, provider, email, access_token, refresh_token, expires_at, scope,
         last_synced_at, last_error, created_at, updated_at
       ) VALUES ($1, 'google', $2, $3, $4, $5, $6, NULL, NULL, $7, $7)
       ON CONFLICT(provider, email) DO UPDATE SET
         access_token = excluded.access_token,
         refresh_token = CASE
           WHEN excluded.refresh_token = '' THEN calendar_accounts.refresh_token
           ELSE excluded.refresh_token END,
         expires_at = excluded.expires_at,
         scope = excluded.scope,
         last_error = NULL,
         updated_at = excluded.updated_at`,
      [input.id, input.email, input.accessToken, input.refreshToken, input.expiresAt, input.scope, now]
    );

    const rows = await db.select<AccountRow[]>(
      `SELECT ${ACCOUNT_COLUMNS} FROM calendar_accounts WHERE provider = 'google' AND email = $1 LIMIT 1`,
      [input.email]
    );
    const account = rows[0];
    if (!account) throw new Error("Calendar account could not be saved");
    return toAccount(account);
  },

  /** Records a re-minted access token. */
  async updateTokens(
    id: string,
    tokens: { accessToken: string; refreshToken?: string; expiresAt: number | null }
  ): Promise<void> {
    const db = await getDatabase();
    await db.execute(
      `UPDATE calendar_accounts
         SET access_token = $2,
             refresh_token = COALESCE($3, refresh_token),
             expires_at = $4,
             updated_at = $5
       WHERE id = $1`,
      [id, tokens.accessToken, tokens.refreshToken ?? null, tokens.expiresAt, new Date().toISOString()]
    );
  },

  /** Stamps the outcome of a sync: `null` error means it succeeded. */
  async recordSync(id: string, error: string | null): Promise<void> {
    const db = await getDatabase();
    const now = new Date().toISOString();
    await db.execute(
      `UPDATE calendar_accounts
         SET last_synced_at = CASE WHEN $2 IS NULL THEN $3 ELSE last_synced_at END,
             last_error = $2,
             updated_at = $3
       WHERE id = $1`,
      [id, error, now]
    );
  },

  /**
   * Forgets an account and everything mirrored from it. Children go first
   * rather than relying on the cascade, so the rows are gone even on a
   * connection that opened without `PRAGMA foreign_keys=ON`.
   */
  async deleteAccount(id: string): Promise<void> {
    const db = await getDatabase();
    await db.execute("DELETE FROM calendar_events WHERE account_id = $1", [id]);
    await db.execute("DELETE FROM calendars WHERE account_id = $1", [id]);
    await db.execute("DELETE FROM calendar_accounts WHERE id = $1", [id]);
  },

  // ── Calendars ─────────────────────────────────────────────────────────────

  async listCalendars(): Promise<Calendar[]> {
    const db = await getDatabase();
    const rows = await db.select<CalendarRow[]>(
      `SELECT ${CALENDAR_COLUMNS} FROM calendars ORDER BY is_primary DESC, summary COLLATE NOCASE ASC`
    );
    return rows.map(toCalendar);
  },

  /**
   * Replaces an account's calendar list with what the provider just returned.
   *
   * `selected` is the user's, not the provider's: an existing row keeps
   * whatever they ticked, and only a calendar we have never seen takes the
   * provider's own default.
   */
  async replaceCalendars(
    accountId: string,
    calendars: Array<Omit<Calendar, "created_at" | "updated_at">>
  ): Promise<void> {
    const db = await getDatabase();
    const now = new Date().toISOString();
    const keep = calendars.map((calendar) => calendar.id);

    for (const calendar of calendars) {
      await db.execute(
        `INSERT INTO calendars (
           id, account_id, calendar_id, summary, description, time_zone, color,
           is_primary, access_role, selected, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)
         ON CONFLICT(id) DO UPDATE SET
           summary = excluded.summary,
           description = excluded.description,
           time_zone = excluded.time_zone,
           color = excluded.color,
           is_primary = excluded.is_primary,
           access_role = excluded.access_role,
           updated_at = excluded.updated_at`,
        [
          calendar.id,
          accountId,
          calendar.calendar_id,
          calendar.summary,
          calendar.description,
          calendar.time_zone,
          calendar.color,
          calendar.is_primary ? 1 : 0,
          calendar.access_role,
          calendar.selected ? 1 : 0,
          now
        ]
      );
    }

    // Calendars the user unsubscribed from on Google's side disappear here too.
    if (keep.length === 0) {
      await db.execute("DELETE FROM calendar_events WHERE account_id = $1", [accountId]);
      await db.execute("DELETE FROM calendars WHERE account_id = $1", [accountId]);
      return;
    }
    const placeholders = keep.map((_, index) => `$${index + 2}`).join(", ");
    await db.execute(
      `DELETE FROM calendar_events
        WHERE account_id = $1 AND calendar_row_id NOT IN (${placeholders})`,
      [accountId, ...keep]
    );
    await db.execute(
      `DELETE FROM calendars WHERE account_id = $1 AND id NOT IN (${placeholders})`,
      [accountId, ...keep]
    );
  },

  async setCalendarSelected(id: string, selected: boolean): Promise<void> {
    const db = await getDatabase();
    await db.execute("UPDATE calendars SET selected = $2, updated_at = $3 WHERE id = $1", [
      id,
      selected ? 1 : 0,
      new Date().toISOString()
    ]);
  },

  // ── Events ────────────────────────────────────────────────────────────────

  /**
   * Swaps in everything one calendar has between `windowStart` and `windowEnd`.
   *
   * Deleting the window first is what makes a cancelled or moved event actually
   * vanish. The bound is inclusive-exclusive on the same comparison the sync
   * uses, so an event that straddles the edge is written by whichever window
   * fetched it and never lands twice.
   */
  async replaceEventWindow(
    calendarRowIdValue: string,
    windowStart: string,
    windowEnd: string,
    events: Array<Omit<CalendarEvent, "created_at" | "updated_at">>
  ): Promise<void> {
    const db = await getDatabase();
    const now = new Date().toISOString();

    await db.execute(
      `DELETE FROM calendar_events
        WHERE calendar_row_id = $1 AND end_at > $2 AND start_at < $3`,
      [calendarRowIdValue, windowStart, windowEnd]
    );

    for (const event of events) {
      await db.execute(
        `INSERT INTO calendar_events (
           id, calendar_row_id, account_id, event_id, title, description, location,
           start_at, end_at, all_day, status, html_link, meeting_url, organizer,
           attendee_count, self_response, color, created_at, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $18)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title,
           description = excluded.description,
           location = excluded.location,
           start_at = excluded.start_at,
           end_at = excluded.end_at,
           all_day = excluded.all_day,
           status = excluded.status,
           html_link = excluded.html_link,
           meeting_url = excluded.meeting_url,
           organizer = excluded.organizer,
           attendee_count = excluded.attendee_count,
           self_response = excluded.self_response,
           color = excluded.color,
           updated_at = excluded.updated_at`,
        [
          event.id,
          event.calendar_row_id,
          event.account_id,
          event.event_id,
          event.title,
          event.description,
          event.location,
          event.start_at,
          event.end_at,
          event.all_day ? 1 : 0,
          event.status,
          event.html_link,
          event.meeting_url,
          event.organizer,
          event.attendee_count,
          event.self_response,
          event.color,
          now
        ]
      );
    }
  },

  /**
   * Every event from a *selected* calendar that overlaps `[start, end)`, joined
   * to its calendar so the UI has a name and a color without a second query.
   */
  async listEventsInWindow(start: string, end: string): Promise<CalendarEventWithCalendar[]> {
    const db = await getDatabase();
    const rows = await db.select<EventJoinRow[]>(
      `SELECT ${EVENT_COLUMNS_QUALIFIED},
              c.summary AS calendar_summary,
              COALESCE(e.color, c.color) AS calendar_color,
              a.email AS account_email
         FROM calendar_events e
         JOIN calendars c ON c.id = e.calendar_row_id
         JOIN calendar_accounts a ON a.id = e.account_id
        WHERE c.selected = 1
          AND e.status IS NOT 'cancelled'
          AND e.end_at > $1
          AND e.start_at < $2
        ORDER BY e.all_day DESC, e.start_at ASC, e.end_at ASC`,
      [start, end]
    );
    return rows.map((row) => toEvent(row)) as CalendarEventWithCalendar[];
  }
};
