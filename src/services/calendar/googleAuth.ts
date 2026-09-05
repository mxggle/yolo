import { invoke } from "@tauri-apps/api/core";
import { createPkcePair, randomToken, readJwtClaims } from "../oauth/pkce";
import { openExternal } from "../../utils/openExternal";

/**
 * Signing in to Google Calendar.
 *
 * The shape is the same one every other desktop sign-in in Yolo uses — OAuth
 * 2.0 with PKCE and a loopback redirect (RFC 8252) — so the user types their
 * Google password into Google's own page in their own browser, never into
 * Yolo. The Rust side owns the one-shot `127.0.0.1` listener (`oauth_start` /
 * `oauth_wait` / `oauth_cancel`); everything here is the protocol on top of it.
 *
 * Two things are specific to Google and worth knowing:
 *
 * - **The client is the user's.** Google requires every desktop app to bring
 *   its own OAuth client, and there is no shared one we could honestly ship.
 *   So the client id (and the secret Google issues alongside it for "Desktop
 *   app" clients) comes from settings. That secret is a client *identifier*,
 *   not a user credential: Google's own docs say installed-app secrets are not
 *   confidential, which is exactly why PKCE is mandatory here.
 * - **The refresh token arrives once.** Google returns one only when the
 *   authorization request asks for offline access *and* re-prompts for
 *   consent, so `prompt=consent` is not optional politeness — without it, a
 *   second sign-in silently yields a grant that dies in an hour.
 *
 * Yolo asks for `calendar.readonly` and nothing more. It mirrors the calendar;
 * it never writes to it.
 */

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";

/**
 * What the grant covers. `openid email` is what lets us label the connection
 * with the address that signed in; the calendar scope is read-only on purpose.
 *
 * Widening this list later forces every connected user back through Google's
 * consent screen, so it is deliberately the smallest set that works.
 */
export const GOOGLE_CALENDAR_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.readonly"
].join(" ");

/** How long the user gets to finish signing in before we stop listening. */
const SIGN_IN_TIMEOUT_SECONDS = 300;

/** Re-mint an access token a minute early, so a request never races the clock. */
const EXPIRY_MARGIN_MS = 60_000;

export type GoogleOAuthClient = {
  clientId: string;
  /** Empty for client types Google issues no secret for. */
  clientSecret: string;
};

export type GoogleTokens = {
  accessToken: string;
  /** Absent when Google chose not to re-issue one; keep the stored token then. */
  refreshToken?: string;
  /** Epoch milliseconds, or null when the response carried no lifetime. */
  expiresAt: number | null;
  scope: string | null;
};

export type GoogleSignIn = GoogleTokens & {
  /** The address that signed in, read out of the id token. */
  email: string;
};

type OauthCallback = {
  code: string | null;
  state: string | null;
  error: string | null;
};

/** True when a stored access token is missing, expired, or about to be. */
export function needsRefresh(expiresAt: number | null, now = Date.now()): boolean {
  if (expiresAt === null) return true;
  return now >= expiresAt - EXPIRY_MARGIN_MS;
}

/** True when a client is configured well enough to attempt a sign-in. */
export function hasGoogleClient(client: GoogleOAuthClient): boolean {
  return client.clientId.trim().length > 0;
}

/**
 * Runs the whole sign-in and resolves with tokens ready to store. Rejects with
 * a message meant for a toast: a cancelled flow, a timeout and a refused
 * exchange all read as sentences, not status codes.
 */
export async function signInWithGoogle(client: GoogleOAuthClient): Promise<GoogleSignIn> {
  if (!hasGoogleClient(client)) {
    throw new Error("Add a Google OAuth client id in Settings → Calendar first");
  }

  const { verifier, challenge } = await createPkcePair();
  const state = randomToken(16);
  // Google accepts any loopback port for a desktop client, so let the OS pick
  // one that is actually free rather than fighting over a fixed number.
  const port = await invoke<number>("oauth_start", { port: null });
  const redirectUri = `http://127.0.0.1:${port}`;

  try {
    await openExternal(authorizeUrl(client, { challenge, state, redirectUri }));

    const callback = await invoke<OauthCallback>("oauth_wait", {
      port,
      timeoutSecs: SIGN_IN_TIMEOUT_SECONDS
    });

    if (callback.error) throw new Error(signInErrorMessage(callback.error));
    if (!callback.code) throw new Error("Sign-in finished without an authorization code");
    if (callback.state !== state) {
      throw new Error("Sign-in response did not match the request — start again");
    }

    const payload = await postForm(client, {
      grant_type: "authorization_code",
      code: callback.code,
      redirect_uri: redirectUri,
      code_verifier: verifier
    });

    const tokens = readTokens(payload);
    if (!tokens.refreshToken) {
      // Without offline access the connection would quietly stop working in an
      // hour. Better to fail now, while the user is still here to fix it.
      throw new Error(
        "Google did not return a refresh token. Remove Yolo at myaccount.google.com/permissions and connect again."
      );
    }

    return { ...tokens, email: readEmail(payload) };
  } finally {
    // Finished or failed, stop listening. Cancelling an already-consumed
    // listener is a no-op.
    await invoke("oauth_cancel", { port }).catch(() => undefined);
  }
}

/**
 * Trades the stored refresh token for a fresh access token. Google does not
 * rotate refresh tokens, so the caller keeps the one it has.
 */
export async function refreshAccessToken(
  client: GoogleOAuthClient,
  refreshToken: string
): Promise<GoogleTokens> {
  const payload = await postForm(client, {
    grant_type: "refresh_token",
    refresh_token: refreshToken
  });
  const tokens = readTokens(payload);
  return { ...tokens, refreshToken: tokens.refreshToken ?? refreshToken };
}

/**
 * Hands the grant back to Google, so disconnecting in Yolo actually removes the
 * app from the user's account rather than only forgetting the token locally.
 *
 * Best-effort: a revoked-already or offline case must not stop the disconnect.
 */
export async function revokeToken(token: string): Promise<void> {
  if (token.trim().length === 0) return;
  try {
    const { fetch } = await import("@tauri-apps/plugin-http");
    await fetch(REVOKE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }).toString()
    });
  } catch (error) {
    console.warn("Could not revoke the Google token", error);
  }
}

export function authorizeUrl(
  client: GoogleOAuthClient,
  params: { challenge: string; state: string; redirectUri: string }
): string {
  const url = new URL(AUTHORIZE_URL);
  url.searchParams.set("client_id", client.clientId.trim());
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GOOGLE_CALENDAR_SCOPES);
  url.searchParams.set("code_challenge", params.challenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("state", params.state);
  // Offline access + a forced consent screen are what produce a refresh token.
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  return url.toString();
}

/** The OAuth token endpoint: form-encoded in, JSON out (RFC 6749). */
async function postForm(
  client: GoogleOAuthClient,
  form: Record<string, string>
): Promise<Record<string, unknown>> {
  // Through the Tauri HTTP plugin, for the same reason every other outbound
  // call is: no browser origin, so no CORS refusal.
  const { fetch } = await import("@tauri-apps/plugin-http");

  const secret = client.clientSecret.trim();
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      ...form,
      client_id: client.clientId.trim(),
      ...(secret.length > 0 ? { client_secret: secret } : {})
    }).toString()
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // Non-JSON body; the status below carries the useful error.
  }

  if (!response.ok) {
    throw new Error(readMessage(payload) ?? `Google refused the sign-in (HTTP ${response.status})`);
  }
  return (payload ?? {}) as Record<string, unknown>;
}

function readTokens(payload: Record<string, unknown>): GoogleTokens {
  const accessToken = typeof payload.access_token === "string" ? payload.access_token : "";
  if (accessToken.length === 0) {
    throw new Error("Google signed you in but returned no access token — try again");
  }
  return {
    accessToken,
    ...(typeof payload.refresh_token === "string"
      ? { refreshToken: payload.refresh_token }
      : {}),
    expiresAt:
      typeof payload.expires_in === "number" ? Date.now() + payload.expires_in * 1000 : null,
    scope: typeof payload.scope === "string" ? payload.scope : null
  };
}

/**
 * The address that signed in. Falls back to a placeholder rather than throwing:
 * the email only labels the connection, and a calendar that syncs under an
 * unnamed account still beats a sign-in that refused to finish.
 */
function readEmail(payload: Record<string, unknown>): string {
  const idToken = typeof payload.id_token === "string" ? payload.id_token : "";
  const claims = idToken.length > 0 ? readJwtClaims(idToken) : null;
  const email = claims?.email;
  return typeof email === "string" && email.length > 0 ? email : "Google account";
}

/** Turns Google's terse callback errors into something worth reading. */
function signInErrorMessage(error: string): string {
  if (error === "access_denied") return "Sign-in was cancelled in the browser";
  return `Google refused the sign-in: ${error}`;
}

function readMessage(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const record = payload as { error_description?: unknown; error?: unknown };
  if (typeof record.error_description === "string") return record.error_description;
  if (typeof record.error === "string") return record.error;
  return null;
}
