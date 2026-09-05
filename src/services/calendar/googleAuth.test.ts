import { describe, expect, it } from "vitest";
import { authorizeUrl, GOOGLE_CALENDAR_SCOPES, hasGoogleClient, needsRefresh } from "./googleAuth";

const client = { clientId: "  123.apps.googleusercontent.com  ", clientSecret: "GOCSPX-x" };

describe("authorizeUrl", () => {
  const url = new URL(
    authorizeUrl(client, {
      challenge: "CHALLENGE",
      state: "STATE",
      redirectUri: "http://127.0.0.1:51234"
    })
  );

  it("asks for offline access and a fresh consent", () => {
    // Google issues a refresh token only when both are present. Without one,
    // the connection silently dies an hour after it is made.
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent");
  });

  it("sends the PKCE challenge, never a verifier", () => {
    expect(url.searchParams.get("code_challenge")).toBe("CHALLENGE");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.toString()).not.toContain("code_verifier");
  });

  it("requests read-only calendar access and nothing more", () => {
    expect(url.searchParams.get("scope")).toBe(GOOGLE_CALENDAR_SCOPES);
    expect(GOOGLE_CALENDAR_SCOPES).toContain("calendar.readonly");
    expect(GOOGLE_CALENDAR_SCOPES).not.toContain("auth/calendar ");
  });

  it("never puts the client secret in a URL the browser will see", () => {
    expect(url.toString()).not.toContain("GOCSPX");
  });

  it("trims a pasted client id", () => {
    expect(url.searchParams.get("client_id")).toBe("123.apps.googleusercontent.com");
  });
});

describe("needsRefresh", () => {
  it("re-mints slightly before the token actually expires", () => {
    const now = 1_000_000;
    expect(needsRefresh(now + 30_000, now)).toBe(true);
    expect(needsRefresh(now + 120_000, now)).toBe(false);
  });

  it("treats an unknown expiry as needing a refresh", () => {
    // A token with no known lifetime is one we cannot vouch for.
    expect(needsRefresh(null)).toBe(true);
  });
});

describe("hasGoogleClient", () => {
  it("needs a client id, but not a secret", () => {
    expect(hasGoogleClient({ clientId: "abc", clientSecret: "" })).toBe(true);
    expect(hasGoogleClient({ clientId: "   ", clientSecret: "secret" })).toBe(false);
  });
});
