import { calendarRepository } from "../../db/calendarRepository";
import type { CalendarAccount } from "../../types";
import { AuthorizationExpired, fetchCalendarList, fetchEvents } from "./googleApi";
import {
  needsRefresh,
  refreshAccessToken,
  type GoogleOAuthClient
} from "./googleAuth";
import { normalizeCalendar, normalizeEvent } from "./normalize";

/**
 * Keeping the local mirror in step with Google.
 *
 * The strategy is deliberately the boring one: fetch a fixed window around
 * today and replace it. Google's incremental sync tokens are tempting, but they
 * are invalidated by exactly the thing this app does constantly — moving the
 * window as the days roll over — and a token that expires leaves you doing a
 * full fetch anyway, with a tombstone-reconciliation code path you only
 * exercise on the bad day. A two-month window is a handful of small requests,
 * so the simple version is also the fast-enough one, and it has a property the
 * clever version does not: an event cancelled, moved, or declined in Google is
 * simply absent from the next fetch, and therefore gone from Yolo.
 *
 * Everything here is best-effort per account: one calendar failing must not
 * cost you the other five, and one account failing must not cost you the other.
 */

/** How far back the mirror reaches. Enough for "what did I do last week?". */
const WINDOW_DAYS_BACK = 14;

/** How far ahead. Enough to plan a couple of months without paging Google. */
const WINDOW_DAYS_FORWARD = 45;

export type SyncOutcome = {
  accountId: string;
  email: string;
  /** Calendars whose events were refreshed. */
  calendarsSynced: number;
  eventsSynced: number;
  /** Set when the account could not be synced at all. */
  error?: string;
};

/** The instants the mirror currently covers, anchored to the local day. */
export function syncWindow(now = new Date()): { start: Date; end: Date } {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - WINDOW_DAYS_BACK);

  const end = new Date(now);
  end.setHours(0, 0, 0, 0);
  end.setDate(end.getDate() + WINDOW_DAYS_FORWARD);

  return { start, end };
}

/**
 * Syncs every connected account. Never rejects: each account's failure is
 * reported in its own outcome and recorded on its row, so the UI can show
 * "Work calendar needs reconnecting" without the other account going dark.
 */
export async function syncAllAccounts(client: GoogleOAuthClient, now = new Date()): Promise<SyncOutcome[]> {
  const accounts = await calendarRepository.listAccounts();
  const outcomes: SyncOutcome[] = [];

  for (const account of accounts) {
    outcomes.push(await syncAccount(account, client, now));
  }

  return outcomes;
}

/** Syncs one account. Never rejects — see `syncAllAccounts`. */
export async function syncAccount(
  account: CalendarAccount,
  client: GoogleOAuthClient,
  now = new Date()
): Promise<SyncOutcome> {
  const base: SyncOutcome = {
    accountId: account.id,
    email: account.email,
    calendarsSynced: 0,
    eventsSynced: 0
  };

  try {
    const token = new TokenHolder(account, client);
    const window = syncWindow(now);
    const timeMin = window.start.toISOString();
    const timeMax = window.end.toISOString();

    const entries = await token.withRetry((accessToken) => fetchCalendarList(accessToken));
    const calendars = entries
      .map((entry) => normalizeCalendar(account.id, entry))
      .filter((calendar): calendar is NonNullable<typeof calendar> => calendar !== null);
    await calendarRepository.replaceCalendars(account.id, calendars);

    // Read back what is stored: `selected` belongs to the user, and only the
    // calendars they actually want on screen are worth fetching events for.
    const stored = await calendarRepository.listCalendars();
    const wanted = stored.filter(
      (calendar) => calendar.account_id === account.id && calendar.selected
    );

    let events = 0;
    const failures: string[] = [];
    for (const calendar of wanted) {
      try {
        const raw = await token.withRetry((accessToken) =>
          fetchEvents(accessToken, calendar.calendar_id, { timeMin, timeMax })
        );
        const normalized = raw
          .map((event) =>
            normalizeEvent(event, {
              accountId: account.id,
              calendarRowId: calendar.id,
              accountEmail: account.email
            })
          )
          .filter((event): event is NonNullable<typeof event> => event !== null);

        await calendarRepository.replaceEventWindow(calendar.id, timeMin, timeMax, normalized);
        events += normalized.length;
        base.calendarsSynced += 1;
      } catch (error) {
        // A single calendar can be unreachable (revoked share, deleted while we
        // were reading) without the account being broken.
        failures.push(`${calendar.summary}: ${messageOf(error)}`);
      }
    }
    base.eventsSynced = events;

    const error = failures.length > 0 && base.calendarsSynced === 0 ? failures.join("; ") : null;
    await calendarRepository.recordSync(account.id, error);
    return error ? { ...base, error } : base;
  } catch (error) {
    const message = messageOf(error);
    await calendarRepository.recordSync(account.id, message);
    return { ...base, error: message };
  }
}

/**
 * Holds the account's access token across a sync, refreshing it at most once
 * per call and writing the new one back.
 *
 * Two things make this worth a small class rather than a wrapper per request:
 * a sync makes many calls with the same token, and Google can reject a token
 * mid-sync (a password change, a revoked grant) even though it looked valid
 * when the sync started.
 */
class TokenHolder {
  private accessToken: string;
  private expiresAt: number | null;
  private refreshToken: string;

  constructor(
    private readonly account: CalendarAccount,
    private readonly client: GoogleOAuthClient
  ) {
    this.accessToken = account.access_token;
    this.expiresAt = account.expires_at;
    this.refreshToken = account.refresh_token;
  }

  /** Runs `call` with a live token, refreshing once if Google refuses it. */
  async withRetry<T>(call: (accessToken: string) => Promise<T>): Promise<T> {
    if (needsRefresh(this.expiresAt)) {
      await this.refresh();
    }

    try {
      return await call(this.accessToken);
    } catch (error) {
      if (!(error instanceof AuthorizationExpired)) throw error;
      await this.refresh();
      return call(this.accessToken);
    }
  }

  private async refresh(): Promise<void> {
    if (this.refreshToken.length === 0) {
      throw new Error("This calendar connection has expired — connect the account again");
    }

    let tokens;
    try {
      tokens = await refreshAccessToken(this.client, this.refreshToken);
    } catch (error) {
      // A refused refresh means the grant is gone (revoked, password changed,
      // client id edited). Say what to do rather than echoing OAuth jargon.
      throw new Error(
        `Google would not renew access for ${this.account.email} — connect the account again (${messageOf(error)})`
      );
    }

    this.accessToken = tokens.accessToken;
    this.expiresAt = tokens.expiresAt;
    if (tokens.refreshToken) this.refreshToken = tokens.refreshToken;

    await calendarRepository.updateTokens(this.account.id, {
      accessToken: tokens.accessToken,
      ...(tokens.refreshToken ? { refreshToken: tokens.refreshToken } : {}),
      expiresAt: tokens.expiresAt
    });
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
