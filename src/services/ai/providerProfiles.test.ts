import { describe, expect, it } from "vitest";
import { switchProviderPatch } from "./providerProfiles";

const base = {
  aiProvider: "openai" as const,
  aiApiKey: "sk-openai",
  aiModel: "gpt-5.1",
  aiBaseUrl: "",
  aiProviderProfiles: {}
};

describe("switchProviderPatch", () => {
  it("stashes the provider being left", () => {
    const patch = switchProviderPatch(base, "anthropic");
    expect(patch.aiProviderProfiles.openai).toEqual({
      apiKey: "sk-openai",
      model: "gpt-5.1",
      baseUrl: ""
    });
    expect(patch.aiProvider).toBe("anthropic");
    expect(patch.aiApiKey).toBe("");
  });

  it("restores credentials saved for the provider being entered", () => {
    const patch = switchProviderPatch(
      {
        ...base,
        aiProviderProfiles: {
          ollama: { apiKey: "", model: "llama3", baseUrl: "http://localhost:11434/v1" }
        }
      },
      "ollama"
    );
    expect(patch.aiModel).toBe("llama3");
    expect(patch.aiBaseUrl).toBe("http://localhost:11434/v1");
  });

  it("round-trips back to a provider without losing its key", () => {
    const away = switchProviderPatch(base, "ollama");
    const back = switchProviderPatch({ ...base, ...away }, "openai");
    expect(back.aiApiKey).toBe("sk-openai");
    expect(back.aiModel).toBe("gpt-5.1");
  });
});
