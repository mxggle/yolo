import type { ChatTurn } from "../providers";
import type { ChatMessage } from "./types";

/**
 * Context compaction (W6, docs/agent-first-plan.md §2.4).
 *
 * Head-truncation drops the *oldest* content first — which, once the thread
 * carries a whole day (W5), is precisely the morning briefing and this
 * morning's decisions. The agent would go amnesiac by mid-afternoon, exactly
 * when the day's constraints matter most.
 *
 * The replacement is three segments:
 *   - `pinned`   today's state block. Recomputed every turn, **never**
 *                summarized, so what is true right now is never second-hand.
 *   - `summary`  a rolling summary of older turns, produced on the aux lane and
 *                watermarked so each run only folds in what is new.
 *   - `verbatim` the most recent turns, untouched, under budget.
 *
 * **Invariant 13: compaction never blocks a turn.** Everything in this module
 * is pure and synchronous; the one asynchronous part (the aux summary) is
 * fire-and-forget and its absence degrades to plain truncation.
 */

export type CompactedContext = {
  pinned: string; // today's state block — recomputed every turn, never summarized
  summary: string | null; // rolling summary of older turns (aux model, watermarked)
  verbatim: ChatTurn[]; // most recent turns, verbatim, under budget
};

/** Upper bound on a stored rolling summary. Keeps the preamble affordable even
 *  after hundreds of turns, and bounds what one bad aux reply can cost. */
export const CONTEXT_SUMMARY_CHAR_CAP = 2_000;

/** How much older material one summary pass will read in a single aux call. */
export const SUMMARY_INPUT_CHAR_CAP = 12_000;

/** Default cost of a message: what it contributes to the prompt. */
function defaultCostOf(message: ChatMessage): number {
  return (message.modelContent ?? message.content).length;
}

/**
 * Split the history at the newest point that still fits `budget`.
 *
 * Walks backwards so the *newest* turns are the ones that survive verbatim, and
 * always keeps at least the last message — a single over-budget turn is the
 * downstream truncator's problem, not a reason to send nothing.
 */
export function planContext(
  messages: ChatMessage[],
  budget: number,
  costOf: (message: ChatMessage) => number = defaultCostOf
): { keep: ChatMessage[]; toSummarize: ChatMessage[] } {
  if (messages.length === 0) return { keep: [], toSummarize: [] };

  let used = 0;
  let cut = messages.length; // index of the first kept message

  for (let i = messages.length - 1; i >= 0; i--) {
    const cost = costOf(messages[i]);
    if (cut < messages.length && used + cost > budget) break;
    used += cost;
    cut = i;
  }

  return { keep: messages.slice(cut), toSummarize: messages.slice(0, cut) };
}

/**
 * Compose the preamble that carries `pinned` + `summary` into the prompt.
 *
 * It goes in the **messages**, never the system prompt: invariant 12 fixes the
 * system prompt's stable-prefix ordering, and appending volatile per-turn text
 * there would invalidate prompt caching on every single turn.
 */
export function renderContextPreamble(pinned: string, summary: string | null): string {
  const blocks: string[] = [];
  const trimmedSummary = summary?.trim() ?? "";
  if (trimmedSummary.length > 0) {
    blocks.push(
      [
        "[Earlier in this conversation — summarized by the app, not written by you.",
        "Standing constraints and decisions recorded here still apply.]",
        trimmedSummary
      ].join("\n")
    );
  }
  const trimmedPinned = pinned.trim();
  if (trimmedPinned.length > 0) {
    blocks.push(`[Today so far — recorded by the app, current as of this turn.]\n${trimmedPinned}`);
  }
  return blocks.join("\n\n");
}

/**
 * Fold the preamble into the turns handed to the provider.
 *
 * `ChatRole` is only `user | assistant`, and no provider adapter merges
 * consecutive same-role turns, so the preamble is folded into the leading user
 * turn when there is one and inserted as its own user turn otherwise. Both
 * shapes keep the alternation every provider expects.
 */
export function withContextPreamble(turns: ChatTurn[], preamble: string): ChatTurn[] {
  if (preamble.trim().length === 0) return turns;
  const [first, ...rest] = turns;
  if (first && first.role === "user") {
    return [{ ...first, content: `${preamble}\n\n${first.content}` }, ...rest];
  }
  return [{ role: "user", content: preamble }, ...turns];
}

// ── The aux-lane summary ────────────────────────────────────────────────────

export type SummaryPlan = {
  /** The messages this pass must read. */
  delta: ChatMessage[];
  /** Whether the existing summary is folded in, or rebuilt from scratch. */
  base: "extend" | "reset";
  /** The id the summary will cover through, once this pass lands. */
  watermark: string;
};

/**
 * Decide what (if anything) the next summary pass should read.
 *
 * `null` means "nothing new" — the common case, and the reason a long idle
 * conversation costs no aux calls. A watermark that no longer appears in the
 * older half (history edited, session switched, messages deleted) resets rather
 * than extends: a summary that silently covers the wrong span is worse than one
 * that costs an extra call.
 */
export function planSummaryUpdate(
  toSummarize: ChatMessage[],
  watermark: string | null
): SummaryPlan | null {
  if (toSummarize.length === 0) return null;
  const last = toSummarize[toSummarize.length - 1];
  if (watermark === last.id) return null;

  const index = watermark ? toSummarize.findIndex((message) => message.id === watermark) : -1;
  const base: SummaryPlan["base"] = watermark !== null && index !== -1 ? "extend" : "reset";
  const delta = index === -1 ? toSummarize : toSummarize.slice(index + 1);
  if (delta.length === 0) return null;

  // Bound one pass, from the **oldest** end, and advance the watermark only as
  // far as this pass actually read. The head is the material at risk — the
  // newest turns are still verbatim in the prompt — and stopping the watermark
  // at the last message read means a big backlog is caught up over several
  // passes instead of having its middle silently skipped forever.
  let used = 0;
  let end = 0;
  for (let i = 0; i < delta.length; i++) {
    used += defaultCostOf(delta[i]);
    end = i + 1;
    if (used >= SUMMARY_INPUT_CHAR_CAP) break;
  }
  const bounded = delta.slice(0, end);

  return { delta: bounded, base, watermark: bounded[bounded.length - 1].id };
}

function renderExchange(message: ChatMessage): string {
  const role = message.role === "user" ? "User" : "Assistant";
  const text = (message.modelContent ?? message.content).trim();
  return `${role}: ${text}`;
}

const SUMMARY_SYSTEM = [
  "You maintain a rolling summary of a long conversation between a user and their time-management assistant.",
  "The summary is the only trace of these exchanges the assistant will still see later, so it must carry what still binds:",
  "- standing constraints and preferences the user set (\"no meetings before 11\", \"keep Fridays clear\")",
  "- decisions made, and commitments either side gave",
  "- work in progress and open questions that were never resolved",
  "Drop pleasantries, restatements, and anything already superseded by a later exchange.",
  "Never invent numbers, dates, or task names — copy them exactly or leave them out.",
  "Write terse plain-text bullets, newest information last. No preamble, no headings, no markdown fences.",
  `Hard limit: ${CONTEXT_SUMMARY_CHAR_CAP} characters.`
].join("\n");

/** Prompt for one summary pass. Pure — the caller owns the model call. */
export function buildSummaryPrompt(
  plan: SummaryPlan,
  existingSummary: string | null
): { system: string; messages: ChatTurn[] } {
  const parts: string[] = [];
  if (plan.base === "extend" && existingSummary && existingSummary.trim().length > 0) {
    parts.push(`EXISTING SUMMARY (rewrite it to include the new exchanges):\n${existingSummary.trim()}`);
  }
  parts.push(`NEW EXCHANGES:\n${plan.delta.map(renderExchange).join("\n\n")}`);
  parts.push("Return the updated summary only.");
  return {
    system: SUMMARY_SYSTEM,
    messages: [{ role: "user", content: parts.join("\n\n") }]
  };
}

/** Normalize an aux reply into a storable summary. "" means "unusable". */
export function parseSummary(raw: string): string {
  const withoutFences = raw
    .replace(/^\s*```[a-zA-Z]*\s*/, "")
    .replace(/```\s*$/, "")
    .trim();
  if (withoutFences.length === 0) return "";
  return withoutFences.length <= CONTEXT_SUMMARY_CHAR_CAP
    ? withoutFences
    : withoutFences.slice(0, CONTEXT_SUMMARY_CHAR_CAP);
}
