import { describe, expect, it } from "vitest";
import {
  buildSummaryPrompt,
  CONTEXT_SUMMARY_CHAR_CAP,
  parseSummary,
  planContext,
  planSummaryUpdate,
  renderContextPreamble,
  withContextPreamble
} from "./compaction";
import type { ChatMessage } from "./types";
import type { ChatTurn } from "../providers";

function message(id: string, content: string, role: "user" | "assistant" = "user"): ChatMessage {
  return { id, role, content, createdAt: "2026-08-20T09:00:00.000Z" };
}

describe("planContext", () => {
  it("keeps nothing to summarize when the history already fits", () => {
    const messages = [message("a", "one"), message("b", "two")];
    const { keep, toSummarize } = planContext(messages, 1_000);
    expect(keep).toEqual(messages);
    expect(toSummarize).toEqual([]);
  });

  it("keeps the newest turns and hands the oldest to the summarizer", () => {
    const messages = [
      message("a", "x".repeat(600)),
      message("b", "y".repeat(600)),
      message("c", "z".repeat(600))
    ];
    const { keep, toSummarize } = planContext(messages, 1_300);
    expect(keep.map((m) => m.id)).toEqual(["b", "c"]);
    expect(toSummarize.map((m) => m.id)).toEqual(["a"]);
  });

  it("never drops the newest turn, even when it alone blows the budget", () => {
    const messages = [message("a", "old"), message("b", "x".repeat(50_000))];
    const { keep, toSummarize } = planContext(messages, 100);
    expect(keep.map((m) => m.id)).toEqual(["b"]);
    expect(toSummarize.map((m) => m.id)).toEqual(["a"]);
  });

  it("splits at a message boundary rather than mid-message", () => {
    const messages = Array.from({ length: 10 }, (_, i) => message(`m${i}`, "x".repeat(100)));
    const { keep, toSummarize } = planContext(messages, 450);
    expect(keep.length + toSummarize.length).toBe(10);
    expect([...toSummarize, ...keep].map((m) => m.id)).toEqual(messages.map((m) => m.id));
  });

  it("handles an empty history", () => {
    expect(planContext([], 1_000)).toEqual({ keep: [], toSummarize: [] });
  });

  it("measures what the caller says a message costs", () => {
    const messages = [message("a", "short"), message("b", "short")];
    const { keep } = planContext(messages, 10, () => 8);
    expect(keep.map((m) => m.id)).toEqual(["b"]);
  });

  it("prefers modelContent when it differs from what was displayed", () => {
    const messages = [
      { ...message("a", "displayed"), modelContent: "x".repeat(500) },
      message("b", "latest")
    ];
    const { keep } = planContext(messages, 300);
    expect(keep.map((m) => m.id)).toEqual(["b"]);
  });
});

describe("renderContextPreamble", () => {
  it("carries both segments, summary first", () => {
    const preamble = renderContextPreamble("2 tasks finished", "User wants no meetings before 11");
    expect(preamble.indexOf("no meetings before 11")).toBeLessThan(preamble.indexOf("2 tasks finished"));
  });

  it("is empty when there is nothing to carry", () => {
    expect(renderContextPreamble("", null)).toBe("");
    expect(renderContextPreamble("   ", "  ")).toBe("");
  });

  it("still carries the pinned block when no summary exists yet", () => {
    const preamble = renderContextPreamble("2 tasks finished", null);
    expect(preamble).toContain("2 tasks finished");
    expect(preamble).toContain("Today so far");
  });

  it("marks both blocks as written by the app, not by the model", () => {
    const preamble = renderContextPreamble("state", "summary");
    expect(preamble).toContain("summarized by the app, not written by you");
    expect(preamble).toContain("recorded by the app");
  });
});

describe("withContextPreamble", () => {
  const turns: ChatTurn[] = [
    { role: "user", content: "first" },
    { role: "assistant", content: "reply" }
  ];

  it("folds into a leading user turn rather than doubling it", () => {
    const result = withContextPreamble(turns, "CONTEXT");
    expect(result).toHaveLength(2);
    expect(result[0].content).toBe("CONTEXT\n\nfirst");
  });

  it("inserts its own user turn when the stream starts with the assistant", () => {
    const result = withContextPreamble([{ role: "assistant", content: "reply" }], "CONTEXT");
    expect(result.map((turn) => turn.role)).toEqual(["user", "assistant"]);
  });

  it("keeps role alternation intact in both shapes", () => {
    for (const input of [turns, [{ role: "assistant" as const, content: "reply" }], []]) {
      const result = withContextPreamble(input, "CONTEXT");
      for (let i = 1; i < result.length; i++) {
        expect(result[i].role).not.toBe(result[i - 1].role);
      }
    }
  });

  it("is a no-op without a preamble", () => {
    expect(withContextPreamble(turns, "")).toBe(turns);
  });
});

describe("planSummaryUpdate", () => {
  const older = [message("a", "one"), message("b", "two"), message("c", "three")];

  it("does nothing when there is nothing older than the window", () => {
    expect(planSummaryUpdate([], null)).toBeNull();
  });

  it("does nothing when the watermark already covers everything", () => {
    expect(planSummaryUpdate(older, "c")).toBeNull();
  });

  it("summarizes everything the first time", () => {
    const plan = planSummaryUpdate(older, null);
    expect(plan).toMatchObject({ base: "reset", watermark: "c" });
    expect(plan?.delta.map((m) => m.id)).toEqual(["a", "b", "c"]);
  });

  it("extends an existing summary with only what is new", () => {
    const plan = planSummaryUpdate(older, "a");
    expect(plan).toMatchObject({ base: "extend", watermark: "c" });
    expect(plan?.delta.map((m) => m.id)).toEqual(["b", "c"]);
  });

  it("rebuilds from scratch when the watermark no longer exists", () => {
    const plan = planSummaryUpdate(older, "deleted-message");
    expect(plan).toMatchObject({ base: "reset" });
    expect(plan?.delta.map((m) => m.id)).toEqual(["a", "b", "c"]);
  });

  it("reads a huge backlog oldest-first and only advances the watermark that far", () => {
    // The head is what is at risk: the newest turns are still verbatim in the
    // prompt. Stopping the watermark where the pass stopped means the rest is
    // picked up next time instead of being skipped forever.
    const many = Array.from({ length: 200 }, (_, i) => message(`m${i}`, "x".repeat(1_000)));
    const plan = planSummaryUpdate(many, null);
    expect(plan?.delta[0].id).toBe("m0");
    expect(plan?.delta.length).toBeLessThan(many.length);
    expect(plan?.watermark).toBe(plan?.delta[plan.delta.length - 1].id);

    const next = planSummaryUpdate(many, plan!.watermark);
    expect(next?.base).toBe("extend");
    expect(next?.delta[0].id).toBe(`m${plan!.delta.length}`);
  });
});

describe("buildSummaryPrompt", () => {
  it("folds the existing summary in when extending", () => {
    const plan = planSummaryUpdate([message("a", "one"), message("b", "two")], "a");
    const { messages } = buildSummaryPrompt(plan!, "No meetings before 11");
    expect(messages[0].content).toContain("EXISTING SUMMARY");
    expect(messages[0].content).toContain("No meetings before 11");
  });

  it("ignores a stale summary when the plan resets", () => {
    const plan = planSummaryUpdate([message("a", "one")], null);
    const { messages } = buildSummaryPrompt(plan!, "stale summary");
    expect(messages[0].content).not.toContain("stale summary");
  });

  it("asks for constraints and forbids invented numbers", () => {
    const plan = planSummaryUpdate([message("a", "one")], null);
    const { system } = buildSummaryPrompt(plan!, null);
    expect(system).toContain("standing constraints");
    expect(system).toContain("Never invent numbers");
  });
});

describe("parseSummary", () => {
  it("strips code fences the aux model may wrap around it", () => {
    expect(parseSummary("```\n- keeps Fridays clear\n```")).toBe("- keeps Fridays clear");
  });

  it("treats an empty reply as unusable", () => {
    expect(parseSummary("   ")).toBe("");
  });

  it("clamps a runaway summary", () => {
    expect(parseSummary("x".repeat(CONTEXT_SUMMARY_CHAR_CAP * 3))).toHaveLength(CONTEXT_SUMMARY_CHAR_CAP);
  });
});
