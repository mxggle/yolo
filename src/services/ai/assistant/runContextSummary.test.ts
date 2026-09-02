import { describe, expect, it, vi } from "vitest";
import { runContextSummary } from "./runContextSummary";
import type { ChatMessage } from "./types";
import type { AiSettings } from "../providers";

const settings = { aiProvider: "anthropic", aiApiKey: "k", aiModel: "aux", aiBaseUrl: "" } as unknown as AiSettings;

function message(id: string, content: string, role: "user" | "assistant" = "user"): ChatMessage {
  return { id, role, content, createdAt: "2026-08-20T09:00:00.000Z" };
}

function deps(generateChat: ReturnType<typeof vi.fn>) {
  return { generateChat, repo: { saveSummary: vi.fn(async () => {}) } };
}

const older = [message("a", "Ground rule: no meetings before 11"), message("b", "Understood.", "assistant")];

describe("runContextSummary", () => {
  it("spends no aux call when nothing has fallen out of the window", async () => {
    const d = deps(vi.fn());
    const result = await runContextSummary(
      { settings, sessionId: "s1", toSummarize: [], existingSummary: null, watermark: null },
      d
    );
    expect(result).toBeNull();
    expect(d.generateChat).not.toHaveBeenCalled();
  });

  it("spends no aux call when the watermark already covers the older half", async () => {
    const d = deps(vi.fn());
    const result = await runContextSummary(
      { settings, sessionId: "s1", toSummarize: older, existingSummary: "s", watermark: "b" },
      d
    );
    expect(result).toBeNull();
    expect(d.generateChat).not.toHaveBeenCalled();
  });

  it("persists the folded summary against the session with its watermark", async () => {
    const d = deps(vi.fn(async () => "- No meetings before 11"));
    const result = await runContextSummary(
      { settings, sessionId: "s1", toSummarize: older, existingSummary: null, watermark: null },
      d
    );
    expect(d.generateChat).toHaveBeenCalledOnce();
    expect(d.repo.saveSummary).toHaveBeenCalledWith("s1", "- No meetings before 11", "b");
    expect(result).toEqual({ summary: "- No meetings before 11", watermark: "b" });
  });

  it("runs at temperature 0 so the same history summarizes the same way", async () => {
    const d = deps(vi.fn(async () => "- something"));
    await runContextSummary(
      { settings, sessionId: "s1", toSummarize: older, existingSummary: null, watermark: null },
      d
    );
    expect(d.generateChat.mock.calls[0][1]).toMatchObject({ temperature: 0 });
  });

  it("keeps the previous summary when the aux model fails (invariant 13)", async () => {
    const d = deps(vi.fn(async () => {
      throw new Error("provider is down");
    }));
    const result = await runContextSummary(
      { settings, sessionId: "s1", toSummarize: older, existingSummary: "previous", watermark: null },
      d
    );
    // No throw, no write: the next turn simply falls back to truncation.
    expect(result).toBeNull();
    expect(d.repo.saveSummary).not.toHaveBeenCalled();
  });

  it("ignores an empty aux reply rather than storing a blank summary", async () => {
    const d = deps(vi.fn(async () => "   "));
    const result = await runContextSummary(
      { settings, sessionId: "s1", toSummarize: older, existingSummary: null, watermark: null },
      d
    );
    expect(result).toBeNull();
    expect(d.repo.saveSummary).not.toHaveBeenCalled();
  });

  it("does not advance the watermark in memory when the write fails", async () => {
    const d = {
      generateChat: vi.fn(async () => "- summary"),
      repo: {
        saveSummary: vi.fn(async () => {
          throw new Error("database is locked");
        })
      }
    };
    const result = await runContextSummary(
      { settings, sessionId: "s1", toSummarize: older, existingSummary: null, watermark: null },
      d
    );
    expect(result).toBeNull();
  });
});
