import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiSettings } from "./providers";

const { fetch } = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch }));

import { clearModelCache, listModels } from "./modelDirectory";

function settings(overrides: Partial<AiSettings> = {}): AiSettings {
  return {
    aiProvider: "openai",
    aiApiKey: "test-key",
    aiModel: "",
    aiBaseUrl: "",
    ...overrides
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

describe("listModels", () => {
  beforeEach(() => {
    fetch.mockReset();
    clearModelCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("lists OpenAI-compatible models, dropping non-chat ones", async () => {
    fetch.mockResolvedValue(
      jsonResponse({
        data: [
          { id: "gpt-5.1" },
          { id: "text-embedding-3-small" },
          { id: "whisper-1" },
          { id: "gpt-4o-mini" }
        ]
      })
    );

    const models = await listModels(settings());

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.openai.com/v1/models");
    expect(init.headers.Authorization).toBe("Bearer test-key");
    expect(models.map((model) => model.id)).toEqual(["gpt-4o-mini", "gpt-5.1"]);
  });

  it("hits the user's own endpoint for local runtimes, without a key", async () => {
    fetch.mockResolvedValue(jsonResponse({ data: [{ id: "llama3" }] }));

    const models = await listModels(settings({ aiProvider: "ollama", aiApiKey: "" }));

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("http://localhost:11434/v1/models");
    expect(init.headers.Authorization).toBeUndefined();
    expect(models).toEqual([{ id: "llama3" }]);
  });

  it("carries Anthropic display names through", async () => {
    fetch.mockResolvedValue(
      jsonResponse({ data: [{ id: "claude-opus-4-8", display_name: "Claude Opus 4.8" }] })
    );

    const models = await listModels(settings({ aiProvider: "anthropic" }));

    expect(fetch.mock.calls[0][0]).toBe("https://api.anthropic.com/v1/models?limit=100");
    expect(models).toEqual([{ id: "claude-opus-4-8", label: "Claude Opus 4.8" }]);
  });

  it("keeps only Gemini models that can generate content", async () => {
    fetch.mockResolvedValue(
      jsonResponse({
        models: [
          {
            name: "models/gemini-2.5-flash",
            displayName: "Gemini 2.5 Flash",
            supportedGenerationMethods: ["generateContent"]
          },
          {
            name: "models/text-embedding-004",
            supportedGenerationMethods: ["embedContent"]
          }
        ]
      })
    );

    const models = await listModels(settings({ aiProvider: "gemini" }));

    expect(models).toEqual([{ id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" }]);
  });

  it("caches per provider+key until forced", async () => {
    // A Response body can only be read once — hand out a fresh one per call.
    fetch.mockImplementation(async () => jsonResponse({ data: [{ id: "gpt-5.1" }] }));

    await listModels(settings());
    await listModels(settings());
    expect(fetch).toHaveBeenCalledTimes(1);

    await listModels(settings(), { force: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("asks for a key before calling a provider that needs one", async () => {
    await expect(listModels(settings({ aiApiKey: "" }))).rejects.toThrow(/API key/i);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("surfaces a rejected key as a readable error", async () => {
    fetch.mockResolvedValue(jsonResponse({ error: { message: "Invalid key" } }, 401));

    await expect(listModels(settings())).rejects.toThrow("Invalid key");
  });
});
