import { fetch } from "@tauri-apps/plugin-http";
import { hasAiKey } from "./aiClient";
import { getProvider } from "./providerCatalog";
import {
  buildChatRequest,
  extractErrorMessage,
  isToolSchemaRejection,
  isUnsupportedTemperatureError,
  parseAiResponse,
  providerHttpError,
  type AiSettings,
  type ChatInput,
  type ParsedToolCall
} from "./providers";

export const AI_REQUEST_TIMEOUT_MS = 60_000;

function requestDeadline(parent?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const onAbort = () => controller.abort(parent?.reason);
  if (parent?.aborted) controller.abort(parent.reason);
  else parent?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(new DOMException("AI request timed out", "TimeoutError")), AI_REQUEST_TIMEOUT_MS);
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      parent?.removeEventListener("abort", onAbort);
    }
  };
}

/**
 * Multi-turn text generation against the configured provider. Like
 * `generateText`, but takes a full message history. One network round-trip per
 * call (no streaming). Goes through the Tauri HTTP plugin so provider APIs that
 * reject browser-origin requests still work.
 */
export async function generateChat(
  settings: AiSettings,
  input: ChatInput,
  signal?: AbortSignal
): Promise<string> {
  const deadline = requestDeadline(signal);
  try {
    return await generateChatWithSignal(settings, input, deadline.signal);
  } finally {
    deadline.cleanup();
  }
}

async function generateChatWithSignal(
  settings: AiSettings,
  input: ChatInput,
  signal: AbortSignal
): Promise<string> {
  if (!hasAiKey(settings)) {
    throw new Error("Add an API key in Settings → AI to use the assistant");
  }

  const request = buildChatRequest(settings, input);

  let response: Response;
  try {
    response = await fetch(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal
    });
  } catch (error) {
    if (isAbortError(error)) throw error;
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not reach the AI provider: ${detail}`);
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    // Non-JSON body; fall through to status handling below.
  }

  if (!response.ok) {
    const detail = extractErrorMessage(payload);
    // Some models (OpenAI GPT-5 / o-series reasoning models, including via
    // OpenAI-compatible proxies) reject any non-default temperature with a 400.
    // Retry once without it instead of failing the whole turn.
    if (isUnsupportedTemperatureError(response.status, detail) && input.temperature !== undefined) {
      return generateChat(settings, { ...input, temperature: undefined }, signal);
    }
    // The provider refused our function declarations. Retry once without them
    // so the turn still completes over the JSON tool-call text protocol rather
    // than dumping a schema-validation blob on the user.
    if (isToolSchemaRejection(response.status, detail) && input.tools && input.tools.length > 0) {
      warnToolSchemaFallback(settings.aiProvider, detail);
      return generateChat(settings, { ...input, tools: undefined }, signal);
    }
    throw providerHttpError(response.status, detail);
  }

  const { text, toolCalls } = parseAiResponse(settings.aiProvider, payload);
  if (text.length === 0 && toolCalls.length > 0) {
    return JSON.stringify({ tool_calls: toolCalls });
  }
  return text;
}

/** The retry keeps the user working, but the declarations still need fixing —
 *  leave a trace in the console so it does not go unnoticed. */
function warnToolSchemaFallback(provider: string, detail: string | null): void {
  console.warn(
    `[ai] ${provider} rejected the tool declarations; retrying without native tool calling. ${detail ?? ""}`.trim()
  );
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "AbortError" || /abort/i.test(error.message))
  );
}

export type StreamCallbacksV2 = {
  onToken?: (chunk: string) => void;
  signal?: AbortSignal;
};

/**
 * Streaming multi-turn generation that returns both accumulated text and the
 * native tool calls the model emitted during the stream. Streams each text
 * delta to `cb.onToken` and adds per-provider streamed tool-call accumulation:
 *
 * - OpenAI/Custom: `delta.tool_calls[].function.{name,arguments}` accumulated
 *   per `index`; arguments JSON parsed once at stream end.
 * - Anthropic: content blocks tracked by `index` across `content_block_start`
 *   / `content_block_delta` / `content_block_stop`; `text_delta` → onToken,
 *   `input_json_delta.partial_json` concatenated into the tool_use block and
 *   parsed when the block stops.
 * - Gemini: text parts streamed via `onToken`; a `functionCall` part in a
 *   streamed candidate becomes a tool call.
 *
 * Falls back to a single non-streamed `parseAiResponse` read when
 * `response.body` isn't a usable stream. An abort via `cb.signal` resolves
 * with whatever accumulated so far — it never throws for aborts.
 */
export async function streamChatV2(
  settings: AiSettings,
  input: ChatInput,
  cb: StreamCallbacksV2
): Promise<{ text: string; toolCalls: ParsedToolCall[]; truncated: boolean }> {
  const deadline = requestDeadline(cb.signal);
  try {
    return await streamChatV2WithSignal(settings, input, { ...cb, signal: deadline.signal });
  } finally {
    deadline.cleanup();
  }
}

async function streamChatV2WithSignal(
  settings: AiSettings,
  input: ChatInput,
  cb: StreamCallbacksV2
): Promise<{ text: string; toolCalls: ParsedToolCall[]; truncated: boolean }> {
  if (!hasAiKey(settings)) {
    throw new Error("Add an API key in Settings → AI to use the assistant");
  }

  const request = buildChatRequest(settings, { ...input, stream: true });

  let response: Response;
  try {
    response = await fetch(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal: cb.signal
    });
  } catch (error) {
    if (isAbortError(error)) return { text: "", toolCalls: [], truncated: false };
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not reach the AI provider: ${detail}`);
  }

  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      // Non-JSON error body; fall through to status handling.
    }
    const detail = extractErrorMessage(payload);
    if (isUnsupportedTemperatureError(response.status, detail) && input.temperature !== undefined) {
      return streamChatV2(settings, { ...input, temperature: undefined }, cb);
    }
    if (isToolSchemaRejection(response.status, detail) && input.tools && input.tools.length > 0) {
      warnToolSchemaFallback(settings.aiProvider, detail);
      return streamChatV2(settings, { ...input, tools: undefined }, cb);
    }
    throw providerHttpError(response.status, detail);
  }

  const body = response.body as ReadableStream<Uint8Array> | null | undefined;
  if (!body || typeof body.getReader !== "function") {
    // Fallback: no usable stream — read the whole body once and parse it.
    const raw = await response.text();
    const parsed = parseAiResponse(settings.aiProvider, JSON.parse(raw));
    const full =
      parsed.text.length === 0 && parsed.toolCalls.length > 0
        ? JSON.stringify({ tool_calls: parsed.toolCalls })
        : parsed.text;
    if (parsed.text.length > 0) {
      cb.onToken?.(full);
    }
    return { text: full, toolCalls: parsed.toolCalls, truncated: parsed.truncated };
  }

  const kind = getProvider(settings.aiProvider).kind;
  let acc = "";
  let truncated = false;
  const toolCalls: ParsedToolCall[] = [];
  // OpenAI / Custom: per-index accumulator for streamed function calls.
  const openaiTools = new Map<number, { id?: string; name: string; args: string }>();
  // Anthropic: per-index content block tracker.
  const anthropicBlocks = new Map<
    number,
    { type: "text" | "tool_use"; id?: string; name?: string; argsString: string }
  >();

  function handleData(data: string): void {
    let json: unknown;
    try {
      json = JSON.parse(data);
    } catch {
      return;
    }
    if (typeof json !== "object" || json === null) return;
    const obj = json as Record<string, unknown>;
    switch (kind) {
      case "openai": {
        const choices = (
          obj as {
            choices?: Array<{
              finish_reason?: string;
              delta?: {
                content?: unknown;
                tool_calls?: Array<{
                  index?: number;
                  id?: string;
                  function?: { name?: string; arguments?: string };
                }>;
              };
            }>;
          }
        ).choices;
        const choice = choices?.[0];
        if (choice?.finish_reason === "length") truncated = true;
        if (!choice?.delta) return;
        const delta = choice.delta;
        if (typeof delta.content === "string" && delta.content.length > 0) {
          acc += delta.content;
          cb.onToken?.(delta.content);
        }
        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            if (typeof tc?.index !== "number" || !tc.function) continue;
            const existing = openaiTools.get(tc.index) ?? { name: "", args: "" };
            if (typeof tc.id === "string" && tc.id.length > 0) {
              existing.id = tc.id;
            }
            if (typeof tc.function.name === "string" && tc.function.name.length > 0) {
              existing.name = tc.function.name;
            }
            if (typeof tc.function.arguments === "string") {
              existing.args += tc.function.arguments;
            }
            openaiTools.set(tc.index, existing);
          }
        }
        break;
      }
      case "anthropic": {
        const type = typeof obj.type === "string" ? obj.type : "";
        if (type === "content_block_start") {
          const index = (obj as { index?: number }).index;
          const block = (
            obj as {
              content_block?: { type?: string; id?: string; name?: string };
            }
          ).content_block;
          if (typeof index !== "number" || !block) return;
          if (block.type === "text") {
            anthropicBlocks.set(index, { type: "text", argsString: "" });
          } else if (block.type === "tool_use") {
            anthropicBlocks.set(index, {
              type: "tool_use",
              ...(typeof block.id === "string" ? { id: block.id } : {}),
              name: typeof block.name === "string" ? block.name : "",
              argsString: ""
            });
          }
        } else if (type === "content_block_delta") {
          const index = (obj as { index?: number }).index;
          const delta = (
            obj as {
              delta?: { type?: string; text?: string; partial_json?: string };
            }
          ).delta;
          if (typeof index !== "number" || !delta) return;
          const block = anthropicBlocks.get(index);
          if (!block) return;
          if (delta.type === "text_delta" && typeof delta.text === "string") {
            acc += delta.text;
            cb.onToken?.(delta.text);
          } else if (
            delta.type === "input_json_delta" &&
            typeof delta.partial_json === "string"
          ) {
            block.argsString += delta.partial_json;
          }
        } else if (type === "content_block_stop") {
          const index = (obj as { index?: number }).index;
          if (typeof index !== "number") return;
          const block = anthropicBlocks.get(index);
          if (!block) return;
          if (block.type === "tool_use" && block.name) {
            toolCalls.push(toParsedCall(block.name, block.argsString, block.id));
          }
          anthropicBlocks.delete(index);
        } else if (type === "message_delta") {
          const delta = (obj as { delta?: { stop_reason?: string } }).delta;
          if (delta?.stop_reason === "max_tokens") truncated = true;
        }
        break;
      }
      case "gemini": {
        const candidates = (
          obj as {
            candidates?: Array<{
              finishReason?: string;
              content?: {
                parts?: Array<{
                  text?: string;
                  functionCall?: { name?: string; args?: Record<string, unknown> };
                  thoughtSignature?: string;
                  thought_signature?: string;
                }>;
              };
            }>;
          }
        ).candidates;
        if (candidates?.[0]?.finishReason === "MAX_TOKENS") truncated = true;
        const parts = candidates?.[0]?.content?.parts;
        if (!Array.isArray(parts)) return;
        for (const p of parts) {
          if (typeof p.text === "string" && p.text.length > 0) {
            acc += p.text;
            cb.onToken?.(p.text);
          }
          if (p.functionCall && typeof p.functionCall.name === "string") {
            const thoughtSignature =
              typeof p.thoughtSignature === "string"
                ? p.thoughtSignature
                : typeof p.thought_signature === "string"
                  ? p.thought_signature
                  : undefined;
            toolCalls.push({
              name: p.functionCall.name,
              args: p.functionCall.args ?? {},
              ...(thoughtSignature !== undefined ? { thoughtSignature } : {})
            });
          }
        }
        break;
      }
    }
  }

  function finalizePending(): void {
    for (const idx of Array.from(openaiTools.keys()).sort((a, b) => a - b)) {
      const entry = openaiTools.get(idx)!;
      if (entry.name) {
        toolCalls.push(toParsedCall(entry.name, entry.args, entry.id));
      }
    }
    openaiTools.clear();
    for (const idx of Array.from(anthropicBlocks.keys()).sort((a, b) => a - b)) {
      const block = anthropicBlocks.get(idx)!;
      if (block.type === "tool_use" && block.name) {
        toolCalls.push(toParsedCall(block.name, block.argsString, block.id));
      }
    }
    anthropicBlocks.clear();
  }

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      if (cb.signal?.aborted) break;
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (line.length === 0 || !line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data.length === 0 || data === "[DONE]") continue;
        handleData(data);
      }
    }
    // Flush any trailing partial line.
    const tail = buffer.trim();
    if (tail.startsWith("data:")) {
      const data = tail.slice(5).trim();
      if (data.length > 0 && data !== "[DONE]") handleData(data);
    }
  } catch (error) {
    if (isAbortError(error)) {
      finalizePending();
      return { text: acc, toolCalls, truncated };
    }
    throw error;
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Ignore — the stream may already be closed.
    }
  }

  finalizePending();
  return { text: acc, toolCalls, truncated };
}

/** Build a ParsedToolCall from accumulated argument JSON. Malformed args (a
 *  truncated or garbled stream) are flagged rather than silently coerced to {},
 *  which for all-optional-args tools would execute with defaults. */
function toParsedCall(name: string, rawArgs: string, id?: string): ParsedToolCall {
  let args: Record<string, unknown> = {};
  let argsInvalid = false;
  if (rawArgs.length > 0) {
    try {
      const parsed = JSON.parse(rawArgs);
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        args = parsed as Record<string, unknown>;
      } else {
        argsInvalid = true;
      }
    } catch {
      argsInvalid = true;
    }
  }
  return { name, args, ...(id ? { id } : {}), ...(argsInvalid ? { argsInvalid: true } : {}) };
}
