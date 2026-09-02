import { fetch } from "@tauri-apps/plugin-http";
import {
  anthropicHeaders,
  extractErrorMessage,
  geminiHeaders,
  openAiCompatibleHeaders,
  providerHttpError,
  resolveBaseUrl,
  type AiSettings
} from "./providers";
import { getProvider } from "./providerCatalog";

export type ModelOption = {
  /** The id sent as `model` in requests. */
  id: string;
  /** Human label when the provider ships one (Anthropic, Gemini). */
  label?: string;
};

/**
 * Ids that are served by chat endpoints' siblings — embeddings, audio, images,
 * moderation. Providers return one flat list, so the picker filters rather than
 * showing a hundred entries the assistant can never call.
 */
const NON_CHAT_MODEL_RE =
  /embed|embedding|whisper|tts|audio|speech|transcribe|dall-e|image|moderation|rerank|clip|guard|vision-encoder/i;

function isChatModel(id: string): boolean {
  return !NON_CHAT_MODEL_RE.test(id);
}

/** Cache key — the same key+endpoint always yields the same catalog. */
function cacheKey(settings: AiSettings): string {
  return `${settings.aiProvider}|${settings.aiBaseUrl.trim()}|${settings.aiApiKey.trim().slice(-6)}`;
}

const cache = new Map<string, ModelOption[]>();

export function clearModelCache(): void {
  cache.clear();
}

async function readJson(url: string, headers: Record<string, string>): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { method: "GET", headers });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not reach the provider: ${detail}`);
  }
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // Non-JSON body — status handling below produces the message.
  }
  if (!response.ok) {
    throw providerHttpError(response.status, extractErrorMessage(payload));
  }
  return payload;
}

type OpenAiModelList = { data?: Array<{ id?: unknown }> };
type AnthropicModelList = { data?: Array<{ id?: unknown; display_name?: unknown }> };
type GeminiModelList = {
  models?: Array<{
    name?: unknown;
    displayName?: unknown;
    supportedGenerationMethods?: unknown;
  }>;
};

/**
 * Ask the provider which models this key can actually call.
 *
 * Every supported protocol exposes a list endpoint (`GET /models` for
 * OpenAI-compatible and Anthropic, `GET /models` on the Gemini base), so the
 * user never has to know or type a model id. Results are cached per
 * provider+endpoint+key until `clearModelCache()` (the picker's refresh).
 */
export async function listModels(
  settings: AiSettings,
  options: { force?: boolean } = {}
): Promise<ModelOption[]> {
  const key = cacheKey(settings);
  if (!options.force) {
    const cached = cache.get(key);
    if (cached) return cached;
  }

  const provider = getProvider(settings.aiProvider);
  if (
    provider.requiresKey &&
    !provider.publicModelList &&
    settings.aiApiKey.trim().length === 0
  ) {
    throw new Error("Add an API key to load the model list");
  }

  const baseUrl = resolveBaseUrl(settings);
  let models: ModelOption[] = [];

  switch (provider.kind) {
    case "anthropic": {
      const payload = (await readJson(
        `${baseUrl}/models?limit=100`,
        anthropicHeaders(settings)
      )) as AnthropicModelList | null;
      models = (payload?.data ?? []).flatMap((entry) =>
        typeof entry.id === "string"
          ? [
              {
                id: entry.id,
                ...(typeof entry.display_name === "string"
                  ? { label: entry.display_name }
                  : {})
              }
            ]
          : []
      );
      break;
    }
    case "gemini": {
      const payload = (await readJson(
        `${baseUrl}/models?pageSize=200`,
        geminiHeaders(settings)
      )) as GeminiModelList | null;
      models = (payload?.models ?? []).flatMap((entry) => {
        if (typeof entry.name !== "string") return [];
        const methods = Array.isArray(entry.supportedGenerationMethods)
          ? entry.supportedGenerationMethods
          : [];
        // Only models that can answer a chat turn belong in the picker.
        if (!methods.includes("generateContent")) return [];
        return [
          {
            id: entry.name.replace(/^models\//, ""),
            ...(typeof entry.displayName === "string" ? { label: entry.displayName } : {})
          }
        ];
      });
      break;
    }
    case "openai": {
      const payload = (await readJson(
        `${baseUrl}/models`,
        openAiCompatibleHeaders(settings)
      )) as OpenAiModelList | null;
      models = (payload?.data ?? []).flatMap((entry) =>
        typeof entry.id === "string" && isChatModel(entry.id) ? [{ id: entry.id }] : []
      );
      models.sort((a, b) => a.id.localeCompare(b.id));
      break;
    }
  }

  cache.set(key, models);
  return models;
}
