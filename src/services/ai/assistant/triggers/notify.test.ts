import { describe, expect, it } from "vitest";
import { shouldNotifyForTrigger } from "./notify";

describe("shouldNotifyForTrigger", () => {
  it("notifies during ordinary use", () => {
    expect(shouldNotifyForTrigger({ focusZen: false, resting: false, restZen: false })).toBe(true);
  });

  it("stays silent during Zen focus", () => {
    expect(shouldNotifyForTrigger({ focusZen: true, resting: false, restZen: false })).toBe(false);
  });

  it("stays silent during a break, minimized or full-screen", () => {
    expect(shouldNotifyForTrigger({ focusZen: false, resting: true, restZen: true })).toBe(false);
    expect(shouldNotifyForTrigger({ focusZen: false, resting: true, restZen: false })).toBe(false);
    expect(shouldNotifyForTrigger({ focusZen: false, resting: false, restZen: true })).toBe(false);
  });
});
