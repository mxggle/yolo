import type { AiProvider } from "../../types";

/**
 * The wire protocol a provider speaks. Most vendors ship an OpenAI-compatible
 * `/chat/completions` endpoint, so `openai` covers everything except Anthropic's
 * Messages API and Gemini's `generateContent`.
 */
export type ProviderKind = "anthropic" | "openai" | "gemini";

export type ProviderGroup = "hosted" | "aggregator" | "local" | "custom";

export type ProviderDef = {
  id: AiProvider;
  label: string;
  kind: ProviderKind;
  group: ProviderGroup;
  /** API base the requests are built on. Empty → the user must supply one. */
  baseUrl: string;
  /** Model used when the user hasn't picked one. Empty → the user must pick. */
  defaultModel: string;
  /** False for local runtimes that accept any (or no) key. */
  requiresKey: boolean;
  /** True when the base URL is part of the user's setup, not a constant. */
  editableBaseUrl?: boolean;
  /** Console page where the user creates a key — shown as a "Get a key" link. */
  keyUrl?: string;
  /** Shape hint shown under the key field, so a wrong key is obvious early. */
  keyPrefix?: string;
  /** Provider supports one-click OAuth (PKCE) instead of pasting a key. */
  oauth?: "openrouter";
  /** The model list is readable without credentials — browse before signing in. */
  publicModelList?: boolean;
  /** One-line positioning shown in the provider picker. */
  blurb?: string;
};

/**
 * Every provider Yolo can talk to, in picker order.
 *
 * Adding a provider that speaks OpenAI's protocol is a single entry here — no
 * request-building or parsing code changes, because `providers.ts` switches on
 * `kind` and reads the base URL from this table.
 */
export const PROVIDERS: ProviderDef[] = [
  {
    id: "anthropic",
    label: "Claude",
    kind: "anthropic",
    group: "hosted",
    baseUrl: "https://api.anthropic.com/v1",
    defaultModel: "claude-opus-4-8",
    requiresKey: true,
    keyUrl: "https://console.anthropic.com/settings/keys",
    keyPrefix: "sk-ant-",
    blurb: "Anthropic"
  },
  {
    id: "openai",
    label: "OpenAI",
    kind: "openai",
    group: "hosted",
    baseUrl: "https://api.openai.com/v1",
    defaultModel: "gpt-5.1",
    requiresKey: true,
    keyUrl: "https://platform.openai.com/api-keys",
    keyPrefix: "sk-",
    blurb: "GPT models"
  },
  {
    id: "gemini",
    label: "Google Gemini",
    kind: "gemini",
    group: "hosted",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    defaultModel: "gemini-2.5-flash",
    requiresKey: true,
    keyUrl: "https://aistudio.google.com/apikey",
    blurb: "AI Studio"
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    kind: "openai",
    group: "aggregator",
    baseUrl: "https://openrouter.ai/api/v1",
    defaultModel: "",
    requiresKey: true,
    keyUrl: "https://openrouter.ai/keys",
    keyPrefix: "sk-or-",
    oauth: "openrouter",
    publicModelList: true,
    blurb: "One key, most models"
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    kind: "openai",
    group: "hosted",
    baseUrl: "https://api.deepseek.com/v1",
    defaultModel: "deepseek-chat",
    requiresKey: true,
    keyUrl: "https://platform.deepseek.com/api_keys",
    keyPrefix: "sk-"
  },
  {
    id: "moonshot",
    label: "Moonshot (Kimi)",
    kind: "openai",
    group: "hosted",
    baseUrl: "https://api.moonshot.cn/v1",
    defaultModel: "kimi-k2-turbo-preview",
    requiresKey: true,
    keyUrl: "https://platform.moonshot.cn/console/api-keys",
    keyPrefix: "sk-"
  },
  {
    id: "zhipu",
    label: "Zhipu (GLM)",
    kind: "openai",
    group: "hosted",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    defaultModel: "glm-4.6",
    requiresKey: true,
    keyUrl: "https://bigmodel.cn/usercenter/apikeys"
  },
  {
    id: "dashscope",
    label: "Alibaba (Qwen)",
    kind: "openai",
    group: "hosted",
    baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    defaultModel: "qwen-plus",
    requiresKey: true,
    keyUrl: "https://bailian.console.aliyun.com/?tab=model#/api-key",
    keyPrefix: "sk-"
  },
  {
    id: "groq",
    label: "Groq",
    kind: "openai",
    group: "hosted",
    baseUrl: "https://api.groq.com/openai/v1",
    defaultModel: "llama-3.3-70b-versatile",
    requiresKey: true,
    keyUrl: "https://console.groq.com/keys",
    keyPrefix: "gsk_",
    blurb: "Fast inference"
  },
  {
    id: "mistral",
    label: "Mistral",
    kind: "openai",
    group: "hosted",
    baseUrl: "https://api.mistral.ai/v1",
    defaultModel: "mistral-large-latest",
    requiresKey: true,
    keyUrl: "https://console.mistral.ai/api-keys"
  },
  {
    id: "xai",
    label: "xAI (Grok)",
    kind: "openai",
    group: "hosted",
    baseUrl: "https://api.x.ai/v1",
    defaultModel: "grok-4",
    requiresKey: true,
    keyUrl: "https://console.x.ai",
    keyPrefix: "xai-"
  },
  {
    id: "ollama",
    label: "Ollama",
    kind: "openai",
    group: "local",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "",
    requiresKey: false,
    editableBaseUrl: true,
    blurb: "Runs on this machine"
  },
  {
    id: "lmstudio",
    label: "LM Studio",
    kind: "openai",
    group: "local",
    baseUrl: "http://localhost:1234/v1",
    defaultModel: "",
    requiresKey: false,
    editableBaseUrl: true,
    blurb: "Runs on this machine"
  },
  {
    id: "custom",
    label: "Custom (OpenAI-compatible)",
    kind: "openai",
    group: "custom",
    baseUrl: "",
    defaultModel: "",
    requiresKey: false,
    editableBaseUrl: true,
    blurb: "Any /v1 endpoint"
  }
];

const BY_ID = new Map(PROVIDERS.map((provider) => [provider.id, provider]));

/** Provider ids that predate the catalog — settings rows may hold any string. */
const FALLBACK_PROVIDER = "anthropic";

export function isKnownProvider(value: string): value is AiProvider {
  return BY_ID.has(value as AiProvider);
}

/** Never throws: an unknown stored id degrades to the default provider. */
export function getProvider(id: AiProvider): ProviderDef {
  return BY_ID.get(id) ?? (BY_ID.get(FALLBACK_PROVIDER as AiProvider) as ProviderDef);
}

export const PROVIDER_GROUP_LABELS: Record<ProviderGroup, string> = {
  hosted: "Hosted",
  aggregator: "Aggregators",
  local: "Local",
  custom: "Custom"
};

/** Kept for call sites that only need a display name (e.g. the assistant dock). */
export const PROVIDER_LABELS: Record<AiProvider, string> = Object.fromEntries(
  PROVIDERS.map((provider) => [provider.id, provider.label])
) as Record<AiProvider, string>;

export const DEFAULT_MODELS: Record<AiProvider, string> = Object.fromEntries(
  PROVIDERS.map((provider) => [provider.id, provider.defaultModel])
) as Record<AiProvider, string>;
