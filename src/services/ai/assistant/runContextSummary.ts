import { generateChat as defaultGenerateChat } from "../chatClient";
import type { AiSettings, ChatInput } from "../providers";
import { assistantSessionRepository } from "../../../db/assistantSessionRepository";
import { buildSummaryPrompt, parseSummary, planSummaryUpdate } from "./compaction";
import type { ChatMessage } from "./types";

/** Coalesce a burst of turns into one summary pass. */
export const CONTEXT_SUMMARY_DEBOUNCE_MS = 2500;

export type RunContextSummaryInput = {
  settings: AiSettings; // aiModel already overridden to the aux model by the caller
  sessionId: string;
  /** Messages that fell out of the verbatim window this turn. */
  toSummarize: ChatMessage[];
  existingSummary: string | null;
  watermark: string | null;
};

export type ContextSummaryRepo = Pick<typeof assistantSessionRepository, "saveSummary">;

export type ContextSummaryDeps = {
  generateChat: (settings: AiSettings, input: ChatInput) => Promise<string>;
  repo: ContextSummaryRepo;
};

const defaultDeps: ContextSummaryDeps = {
  generateChat: defaultGenerateChat,
  repo: assistantSessionRepository
};

/**
 * Background context summary: gate → prompt → one aux LLM call → parse →
 * persist. The same discipline as `runMemoryReview` (docs/ai-architecture.md
 * §3.8) and for the same reason — **invariant 13: compaction never blocks a
 * turn.** It is debounced and fire-and-forget by the caller, it never throws,
 * and every failure path leaves the stored summary exactly as it was, so the
 * next turn simply falls back to the truncation path.
 *
 * Returns the new summary + watermark when one landed, so the caller can update
 * its cache without a re-read; `null` means "nothing changed".
 */
export async function runContextSummary(
  input: RunContextSummaryInput,
  deps: ContextSummaryDeps = defaultDeps
): Promise<{ summary: string; watermark: string } | null> {
  const plan = planSummaryUpdate(input.toSummarize, input.watermark);
  if (!plan) return null;

  const { system, messages } = buildSummaryPrompt(plan, input.existingSummary);

  let raw: string;
  try {
    raw = await deps.generateChat(input.settings, { system, messages, temperature: 0 });
  } catch {
    return null; // network/provider error — keep the summary we already have
  }

  const summary = parseSummary(raw);
  if (summary.length === 0) return null;

  try {
    await deps.repo.saveSummary(input.sessionId, summary, plan.watermark);
  } catch {
    return null; // could not persist — don't advance the watermark in memory either
  }

  return { summary, watermark: plan.watermark };
}
