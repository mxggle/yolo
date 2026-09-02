import { describe, expect, it } from "vitest";
import type { ChatMessage } from "./types";
import {
  CONVERSATION_PROMPT_CHAR_BUDGET,
  restoreHistoryActions,
  toBudgetedChatTurns,
  toCompactedChatTurns
} from "./conversationState";
import { runContextSummary } from "./runContextSummary";

function message(id: string, role: "user" | "assistant", content: string): ChatMessage {
  return { id, role, content, createdAt: "2026-06-20T00:00:00Z" };
}

describe("assistant conversation state", () => {
  it("keeps the newest intent while enforcing a deterministic history budget", () => {
    const turns = toBudgetedChatTurns([
      message("u1", "user", "old".repeat(10_000)),
      message("a1", "assistant", "middle".repeat(5_000)),
      message("u2", "user", "LATEST REQUEST")
    ]);
    expect(turns[turns.length - 1].content).toBe("LATEST REQUEST");
    expect(turns.reduce((sum, turn) => sum + turn.content.length, 0)).toBeLessThanOrEqual(24_000);
  });

  it("does not let the trim marker overflow a nearly exhausted budget", () => {
    const turns = toBudgetedChatTurns([
      message("u1", "user", "old context"),
      message("a1", "assistant", "x".repeat(23_999))
    ]);
    expect(turns.reduce((sum, turn) => sum + turn.content.length, 0)).toBe(24_000);
    expect(turns[turns.length - 1].content).toHaveLength(23_999);
  });

  it("fails restored pending approvals closed", () => {
    const restored = restoreHistoryActions([
      {
        ...message("a1", "assistant", "queued"),
        toolCalls: [
          {
            id: "tc1",
            name: "update_task",
            args: {},
            category: "write",
            destructive: false,
            summary: "Queued",
            status: "pending"
          }
        ]
      }
    ]);
    expect(restored[0].toolCalls?.[0].status).toBe("dismissed");
  });
});

// ── Context compaction (W6) ────────────────────────────────────────────────

describe("toCompactedChatTurns", () => {
  it("behaves exactly like truncation when there is nothing to carry forward", () => {
    const messages = [message("u1", "user", "hello"), message("a1", "assistant", "hi")];
    const result = toCompactedChatTurns(messages, { pinned: "", summary: null });
    expect(result.turns).toEqual(toBudgetedChatTurns(messages));
    expect(result.degraded).toBe(false);
    expect(result.toSummarize).toEqual([]);
  });

  it("passes the pinned block through untouched and never offers it for summarization", () => {
    const messages = Array.from({ length: 200 }, (_, i) =>
      message(`m${i}`, i % 2 === 0 ? "user" : "assistant", "x".repeat(400))
    );
    const pinned = "What happened today: 3 started, 2 completed";

    const result = toCompactedChatTurns(messages, { pinned, summary: "older stuff" });

    // Recomputed every turn, verbatim in the prompt, and absent from the
    // material handed to the aux summarizer.
    expect(result.compacted.pinned).toBe(pinned);
    expect(result.turns[0].content).toContain(pinned);
    expect(result.toSummarize.some((m) => m.content.includes(pinned))).toBe(false);
    expect(result.toSummarize.length).toBeGreaterThan(0);
  });

  it("keeps the whole prompt inside the char budget", () => {
    const messages = Array.from({ length: 200 }, (_, i) =>
      message(`m${i}`, i % 2 === 0 ? "user" : "assistant", "x".repeat(400))
    );
    const result = toCompactedChatTurns(messages, {
      pinned: "y".repeat(500),
      summary: "z".repeat(1_500)
    });
    const total = result.turns.reduce((sum, turn) => sum + turn.content.length, 0);
    expect(total).toBeLessThanOrEqual(CONVERSATION_PROMPT_CHAR_BUDGET);
  });

  it("degrades to the truncation path instead of throwing (invariant 13)", () => {
    const messages = [message("u1", "user", "hello"), message("a1", "assistant", "hi")];
    const exploding = {
      get pinned(): string {
        throw new Error("today's state could not be computed");
      },
      summary: null
    };

    const result = toCompactedChatTurns(messages, exploding);

    expect(result.degraded).toBe(true);
    expect(result.turns).toEqual(toBudgetedChatTurns(messages));
    expect(result.toSummarize).toEqual([]);
  });
});

describe("a 200-turn session (M3 acceptance)", () => {
  const CONSTRAINT = "no meetings before 11:00, afternoons are for deep work";

  function longSession(): ChatMessage[] {
    const messages: ChatMessage[] = [
      message("m0", "user", `Ground rule for today: ${CONSTRAINT}.`),
      message("m1", "assistant", "Understood — I'll plan around that.")
    ];
    for (let i = 2; i < 200; i++) {
      messages.push(
        message(
          `m${i}`,
          i % 2 === 0 ? "user" : "assistant",
          `Turn ${i}. ${"filler about some ordinary task. ".repeat(12)}`
        )
      );
    }
    return messages;
  }

  it("loses the morning constraint under plain head-truncation", () => {
    // The problem W6 exists to solve, asserted rather than asserted-about.
    const turns = toBudgetedChatTurns(longSession());
    expect(turns.map((turn) => turn.content).join("\n")).not.toContain(CONSTRAINT);
  });

  it("still honors the morning constraint once the summary has been folded in", async () => {
    const messages = longSession();

    // Turn N: the older half falls out of the verbatim window.
    const first = toCompactedChatTurns(messages, { pinned: "", summary: null });
    expect(first.toSummarize.length).toBeGreaterThan(0);
    expect(first.toSummarize.some((m) => m.content.includes(CONSTRAINT))).toBe(true);

    // The aux lane folds it into a rolling summary and persists it.
    const saved: { summary: string; watermark: string }[] = [];
    const result = await runContextSummary(
      {
        settings: { aiProvider: "anthropic", aiApiKey: "k", aiModel: "aux", aiBaseUrl: "" } as never,
        sessionId: "ses1",
        toSummarize: first.toSummarize,
        existingSummary: null,
        watermark: null
      },
      {
        generateChat: async (_settings, input) => {
          // Stand-in for the aux model: it can only carry forward what it was
          // actually shown, so this asserts the constraint reached the prompt.
          expect(input.messages[0].content).toContain(CONSTRAINT);
          return `- Standing constraint: ${CONSTRAINT}`;
        },
        repo: {
          saveSummary: async (_id, summary, watermark) => {
            saved.push({ summary, watermark });
          }
        }
      }
    );
    expect(result?.summary).toContain(CONSTRAINT);
    expect(saved).toHaveLength(1);

    // Turn N+1: the constraint is back in the prompt, and still under budget.
    const next = toCompactedChatTurns(messages, {
      pinned: "What happened today (recorded by the app): 2 started, 1 completed",
      summary: saved[0].summary
    });
    const prompt = next.turns.map((turn) => turn.content).join("\n");
    expect(prompt).toContain(CONSTRAINT);
    expect(prompt).toContain("2 started, 1 completed");
    expect(
      next.turns.reduce((sum, turn) => sum + turn.content.length, 0)
    ).toBeLessThanOrEqual(CONVERSATION_PROMPT_CHAR_BUDGET);
  });

  it("keeps the newest turn last, however long the session runs", () => {
    const messages = [...longSession(), message("last", "user", "So what should I do now?")];
    const { turns } = toCompactedChatTurns(messages, { pinned: "state", summary: "summary" });
    expect(turns[turns.length - 1].content).toBe("So what should I do now?");
  });
});
