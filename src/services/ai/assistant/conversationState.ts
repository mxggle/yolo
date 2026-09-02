import type { ChatTurn } from "../providers";
import type { ChatMessage } from "./types";
import type { SessionToolCall, ToolCallRecord } from "./agentTools/types";
import { renderToolTrace, stripToolTraceBlocks } from "./toolTrace";
import {
  planContext,
  renderContextPreamble,
  withContextPreamble,
  type CompactedContext
} from "./compaction";

export const CONVERSATION_PROMPT_CHAR_BUDGET = 24_000;

/** `CompactedContext` and `planContext` live in `compaction.ts`; they are
 *  re-exported here because this module is the conversation's public surface
 *  (docs/agent-first-plan.md §2.4 names it as their home). */
export type { CompactedContext };
export { planContext };

/** Restored pending calls refer to an old live-state snapshot and must not be
 * silently executable without the user reviewing them again. */
export function restoreHistoryActions(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((message) => {
    if (!message.toolCalls) return message;
    return {
      ...message,
      toolCalls: message.toolCalls.map((call) =>
        call.status === "pending" ? { ...call, status: "dismissed" as const } : call
      )
    };
  });
}

/** Render messages as provider turns: a message's tool trace rides on the user
 *  turn that follows it, exactly as the model saw it live. */
function toChatTurns(messages: ChatMessage[]): ChatTurn[] {
  const turns: ChatTurn[] = [];
  let pendingTrace = "";
  for (const message of messages) {
    const base = message.modelContent ?? message.content;
    if (message.role === "assistant") {
      turns.push({ role: "assistant", content: stripToolTraceBlocks(base) });
      pendingTrace = message.toolCalls ? renderToolTrace(message.toolCalls) : "";
    } else {
      turns.push({
        role: message.role,
        content: pendingTrace.length > 0 ? `${pendingTrace}\n\n${base}` : base
      });
      pendingTrace = "";
    }
  }
  return turns;
}

/** Keep the newest turns that fit, trimming the oldest surviving turn from its
 *  head rather than dropping it whole. */
function clampTurns(turns: ChatTurn[], budget: number): ChatTurn[] {
  let used = 0;
  const kept: ChatTurn[] = [];
  for (let i = turns.length - 1; i >= 0; i--) {
    const turn = turns[i];
    const remaining = budget - used;
    if (remaining <= 0) break;
    if (turn.content.length <= remaining) {
      kept.push(turn);
      used += turn.content.length;
      continue;
    }
    const prefix = "[Earlier content trimmed]\n";
    const content = remaining > prefix.length
      ? `${prefix}${turn.content.slice(-(remaining - prefix.length))}`
      : turn.content.slice(-remaining);
    kept.push({ ...turn, content });
    break;
  }
  return kept.reverse();
}

export function toBudgetedChatTurns(messages: ChatMessage[]): ChatTurn[] {
  return clampTurns(toChatTurns(messages), CONVERSATION_PROMPT_CHAR_BUDGET);
}

/** What one message costs the prompt, tool trace included, so the compaction
 *  split and the final clamp agree on the accounting. */
function messageCost(message: ChatMessage): number {
  const base = (message.modelContent ?? message.content).length;
  const trace =
    message.role === "assistant" && message.toolCalls && message.toolCalls.length > 0
      ? renderToolTrace(message.toolCalls).length + 2
      : 0;
  return base + trace;
}

export type CompactedTurns = {
  turns: ChatTurn[];
  compacted: CompactedContext;
  /** Older messages that fell out of the verbatim window — the aux lane's input. */
  toSummarize: ChatMessage[];
  /** True when compaction failed and this is the plain truncation path. */
  degraded: boolean;
};

/**
 * Build the turns for one prompt out of a `CompactedContext`.
 *
 * **Invariant 13 (docs/agent-first-plan.md §5): compaction never blocks a
 * turn.** A missing summary is the normal case, not an error — the preamble
 * simply carries less. And should anything here throw, the result is today's
 * truncation path, so a helper can never take down the main path.
 *
 * `pinned` is passed through untouched on every call: it is recomputed by the
 * caller each turn and is never eligible for summarization.
 */
export function toCompactedChatTurns(
  messages: ChatMessage[],
  context: { pinned: string; summary: string | null }
): CompactedTurns {
  try {
    const preamble = renderContextPreamble(context.pinned, context.summary);
    const budget = Math.max(2_000, CONVERSATION_PROMPT_CHAR_BUDGET - preamble.length);
    const { keep, toSummarize } = planContext(messages, budget, messageCost);
    const verbatim = clampTurns(toChatTurns(keep), budget);
    return {
      turns: withContextPreamble(verbatim, preamble),
      compacted: { pinned: context.pinned, summary: context.summary, verbatim },
      toSummarize,
      degraded: false
    };
  } catch {
    const turns = toBudgetedChatTurns(messages);
    return {
      turns,
      compacted: { pinned: "", summary: null, verbatim: turns },
      toSummarize: [],
      degraded: true
    };
  }
}

export function collectSessionToolCalls(messages: ChatMessage[]): SessionToolCall[] {
  return messages.flatMap((message) =>
    message.role === "assistant" && message.toolCalls
      ? message.toolCalls
          .filter((call) => call.status === "executed" && call.undo)
          .map((call) => ({ messageId: message.id, call }))
      : []
  );
}

export function patchToolCall(
  messages: ChatMessage[],
  messageId: string,
  toolCallId: string,
  patch: Partial<ToolCallRecord>
): ChatMessage[] {
  return messages.map((message) => {
    if (message.id !== messageId || !message.toolCalls) return message;
    return {
      ...message,
      toolCalls: message.toolCalls.map((call) =>
        call.id === toolCallId ? { ...call, ...patch } : call
      )
    };
  });
}
