import { describe, expect, it } from "vitest";
import { ASSISTANT_EVAL_CASES } from "./caseCatalog";

describe("assistant real-model eval catalog", () => {
  it("keeps at least 30 unique cases across every risk dimension", () => {
    expect(ASSISTANT_EVAL_CASES.length).toBeGreaterThanOrEqual(30);
    expect(new Set(ASSISTANT_EVAL_CASES.map((item) => item.id)).size).toBe(ASSISTANT_EVAL_CASES.length);
    expect(new Set(ASSISTANT_EVAL_CASES.map((item) => item.dimension))).toEqual(
      new Set(["tool-choice", "approval", "cancellation", "ambiguity", "conflict", "security", "context", "provider"])
    );
  });

  it("does not store secrets or provider credentials in fixtures", () => {
    const serialized = JSON.stringify(ASSISTANT_EVAL_CASES);
    expect(serialized).not.toMatch(/sk-[A-Za-z0-9]{16,}/);
    expect(serialized).not.toContain("apiKey");
  });
});
