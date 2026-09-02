/** Pull the outermost JSON object out of a model reply, tolerating code fences
 *  or stray prose around it. Returns null if no object-looking span is found. */
function extractJsonObject(raw: string): string | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  return raw.slice(start, end + 1);
}

export type ParsedToolCall = {
  name: string;
  args: unknown;
  /** Provider-native call id (OpenAI/Anthropic). Absent for Gemini and for
   *  calls parsed from the JSON text fallback. */
  id?: string;
  /** Gemini thinking signature that must stay attached to its original
   *  functionCall part when the model turn is replayed. */
  thoughtSignature?: string;
  /** True when the provider streamed argument JSON that did not parse (usually
   *  a truncated response). The call must not execute — for all-optional-args
   *  tools `{}` would be "valid" and run with defaults the model never chose. */
  argsInvalid?: boolean;
};

/** Parse a tool-call turn. Returns null when the text is a final markdown answer. */
export function parseToolCalls(raw: string): ParsedToolCall[] | null {
  const candidate = extractJsonObject(raw);
  if (!candidate) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return null;
  }

  if (typeof parsed !== "object" || parsed === null) return null;
  const calls = (parsed as Record<string, unknown>).tool_calls;
  if (!Array.isArray(calls)) return null;

  const cleaned = calls
    .filter(
      (entry): entry is Record<string, unknown> =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as Record<string, unknown>).name === "string"
    )
    .map((entry) => ({
      name: String(entry.name),
      args: entry.args ?? {},
      ...(typeof entry.thoughtSignature === "string"
        ? { thoughtSignature: entry.thoughtSignature }
        : {})
    }));

  return cleaned.length > 0 ? cleaned : null;
}
