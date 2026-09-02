import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { fetch } from "@tauri-apps/plugin-http";
import { openExternal } from "../../utils/openExternal";

/**
 * One-click provider sign-in via OAuth PKCE.
 *
 * OpenRouter is the provider that offers it: the user authorizes in their
 * browser and we receive an authorization code on a loopback port, which we
 * exchange for a key the *user* owns and can revoke. Nothing is proxied through
 * a server of ours — there is none — which is exactly why PKCE (no client
 * secret) is the right flow here.
 */
const OPENROUTER_AUTH_URL = "https://openrouter.ai/auth";
const OPENROUTER_EXCHANGE_URL = "https://openrouter.ai/api/v1/auth/keys";

type OauthCallback = { code?: string | null; error?: string | null };

function base64Url(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** RFC 7636 verifier + S256 challenge. */
async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const random = new Uint8Array(32);
  crypto.getRandomValues(random);
  const verifier = base64Url(random.buffer);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64Url(digest) };
}

/** Resolves with the authorization code the browser redirected back to us. */
function awaitCallback(): { port: Promise<number>; code: Promise<string> } {
  let resolveCode: (code: string) => void = () => {};
  let rejectCode: (error: Error) => void = () => {};
  const code = new Promise<string>((resolve, reject) => {
    resolveCode = resolve;
    rejectCode = reject;
  });

  const port = (async () => {
    const unlisten = await listen<OauthCallback>("oauth://callback", (event) => {
      void unlisten();
      if (event.payload.code) {
        resolveCode(event.payload.code);
      } else {
        rejectCode(new Error(event.payload.error ?? "Sign-in was cancelled"));
      }
    });
    try {
      return await invoke<number>("start_oauth_callback");
    } catch (error) {
      void unlisten();
      throw error instanceof Error ? error : new Error(String(error));
    }
  })();

  return { port, code };
}

/**
 * Run the full flow and return an API key. Throws with a user-readable message
 * if the user cancels, the window times out, or the exchange is refused.
 */
export async function connectOpenRouter(): Promise<string> {
  if (!isTauri()) {
    throw new Error("Connecting with OpenRouter needs the desktop app");
  }
  const { verifier, challenge } = await createPkcePair();
  const { port, code } = awaitCallback();
  const callbackUrl = `http://localhost:${await port}/callback`;

  const authUrl = `${OPENROUTER_AUTH_URL}?callback_url=${encodeURIComponent(
    callbackUrl
  )}&code_challenge=${challenge}&code_challenge_method=S256`;
  await openExternal(authUrl);

  const authorizationCode = await code;

  const response = await fetch(OPENROUTER_EXCHANGE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      code: authorizationCode,
      code_verifier: verifier,
      code_challenge_method: "S256"
    })
  });
  const payload = (await response.json().catch(() => null)) as { key?: unknown } | null;
  if (!response.ok || typeof payload?.key !== "string") {
    throw new Error("OpenRouter did not return a key — try again");
  }
  return payload.key;
}
