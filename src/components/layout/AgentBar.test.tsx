import { beforeEach, describe, expect, it } from "vitest";
import { fireClick, render } from "../assistant/_render";
import { useUiStore } from "../../stores/uiStore";
import { AgentBar } from "./AgentBar";

/**
 * The bar carries the load-bearing half of the shell fix: with the Thread
 * collapsed by default, this row is the *only* always-present way into the
 * conversation. If it stops rendering, or stops opening the Thread, the agent
 * becomes unreachable without a keyboard shortcut nobody was told about.
 */

function bar(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>("button[aria-keyshortcuts]");
}

beforeEach(() => {
  useUiStore.setState({ assistantOpen: false, shellPane: "canvas" });
});

describe("AgentBar", () => {
  it("offers a way in while the conversation is collapsed", () => {
    const container = render(<AgentBar />);
    expect(bar(container)).not.toBeNull();
  });

  it("steps aside once the conversation is expanded — it owns its own composer", () => {
    useUiStore.setState({ assistantOpen: true });
    const container = render(<AgentBar />);
    expect(bar(container)).toBeNull();
  });

  it("expands the conversation and brings it forward when used", () => {
    const container = render(<AgentBar />);
    fireClick(bar(container)!);

    expect(useUiStore.getState().assistantOpen).toBe(true);
    // Single-column windows show one pane at a time; the click has to move the
    // shell there too, or on a narrow window nothing visible happens.
    expect(useUiStore.getState().shellPane).toBe("thread");
  });

  it("advertises the shortcut, so the row teaches the faster path", () => {
    const container = render(<AgentBar />);
    expect(bar(container)?.getAttribute("aria-keyshortcuts")).toContain("J");
    expect(container.querySelector("kbd")?.textContent).toMatch(/J$/);
  });
});
