/**
 * PKCE (RFC 7636) primitives, shared by every browser sign-in Yolo runs — the
 * AI providers and the calendar connection alike.
 *
 * The point of PKCE is that the app proves the code it redeems is the one it
 * asked for: only the SHA-256 `challenge` goes to the provider, and the
 * `verifier` that produced it never leaves this process. A code intercepted on
 * the loopback redirect is then worthless to whoever caught it.
 */

/**
 * A verifier and its S256 challenge. The verifier is 43 base64url characters —
 * the shortest length RFC 7636 allows, from 32 bytes of CSPRNG output.
 */
export async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const verifier = randomToken(32);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64Url(new Uint8Array(digest)) };
}

/** `bytes` bytes of CSPRNG output as a base64url string (no padding). */
export function randomToken(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return base64Url(buffer);
}

export function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Reads a JWT's claim set without verifying it.
 *
 * Deliberately unverified: these tokens come straight from a provider's token
 * endpoint over TLS, and the claims are only ever used to *label* things (which
 * account signed in), never to grant anything. Anything unparseable reads as
 * `null` rather than throwing, so a surprising token costs a label, not a flow.
 */
export function readJwtClaims(token: string): Record<string, unknown> | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const claims: unknown = JSON.parse(json);
    return typeof claims === "object" && claims !== null
      ? (claims as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
