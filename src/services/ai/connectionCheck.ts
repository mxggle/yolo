import { fetch } from "@tauri-apps/plugin-http";
import {
  buildChatRequest,
  extractErrorMessage,
  providerHttpError,
  resolveModel,
  type AiSettings
} from "./providers";
import { getProvider } from "./providerCatalog";

export type ConnectionResult =
  | { ok: true; latencyMs: number; model: string }
  | { ok: false; message: string };

const TEST_TIMEOUT_MS = 20_000;

/**
 * Send the smallest possible real turn to the configured provider.
 *
 * A models-list call would only prove the key is valid; this proves the whole
 * path the app actually uses — endpoint, key, *and* the chosen model id, which
 * is where most misconfigurations bite (a model the key can't access).
 */
export async function testConnection(settings: AiSettings): Promise<ConnectionResult> {
  const provider = getProvider(settings.aiProvider);
  if (provider.requiresKey && settings.aiApiKey.trim().length === 0) {
    return { ok: false, message: "Add an API key first" };
  }
  if (resolveModel(settings).trim().length === 0) {
    return { ok: false, message: "Pick a model first" };
  }

  let request;
  try {
    request = buildChatRequest(settings, {
      system: "Reply with the single word OK.",
      messages: [{ role: "user", content: "ping" }],
      maxTokens: 16
    });
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }

  const started = performance.now();
  try {
    const response = await fetch(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(TEST_TIMEOUT_MS)
    });
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      // Fall through: the status alone carries the verdict.
    }
    if (!response.ok) {
      return {
        ok: false,
        message: providerHttpError(response.status, extractErrorMessage(payload)).message
      };
    }
    return {
      ok: true,
      latencyMs: Math.round(performance.now() - started),
      model: resolveModel(settings)
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `Could not reach the provider: ${detail}` };
  }
}
