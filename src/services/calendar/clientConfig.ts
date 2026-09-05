import type { AppSettings } from "../../types";
import type { GoogleOAuthClient } from "./googleAuth";

/**
 * Where the Google OAuth client comes from.
 *
 * Google requires every desktop app to register its own client, and a client
 * id in a shipped binary is public by construction — so there is no version of
 * this that is "hidden". Yolo therefore reads it from two places, in order:
 *
 * 1. What the user pasted in Settings → Calendar. Someone connecting their own
 *    Google Cloud project should always win.
 * 2. `VITE_GOOGLE_CLIENT_ID` / `VITE_GOOGLE_CLIENT_SECRET`, baked in at build
 *    time. A distributed build that sets these connects with no setup at all;
 *    a build from source without them falls back to (1) and says so in the UI.
 */

const ENV_CLIENT_ID = readEnv("VITE_GOOGLE_CLIENT_ID");
const ENV_CLIENT_SECRET = readEnv("VITE_GOOGLE_CLIENT_SECRET");

function readEnv(key: string): string {
  const value = (import.meta.env as Record<string, unknown>)[key];
  return typeof value === "string" ? value.trim() : "";
}

/** True when the build itself ships a client, so setup can stay out of the way. */
export function hasBundledGoogleClient(): boolean {
  return ENV_CLIENT_ID.length > 0;
}

/** The client to sign in with, given the current settings. */
export function googleClientFrom(
  settings: Pick<AppSettings, "googleClientId" | "googleClientSecret">
): GoogleOAuthClient {
  const clientId = settings.googleClientId.trim();
  if (clientId.length > 0) {
    return { clientId, clientSecret: settings.googleClientSecret.trim() };
  }
  return { clientId: ENV_CLIENT_ID, clientSecret: ENV_CLIENT_SECRET };
}
