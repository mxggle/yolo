import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ReactNode } from "react";
import { afterEach, vi } from "vitest";
import { TooltipProvider } from "../ui/Tooltip";

// jsdom ships no ResizeObserver, and Radix's popper layer (tooltips, menus)
// measures with one. A no-op observer is enough: these tests assert markup and
// behaviour, never geometry.
if (!("ResizeObserver" in globalThis)) {
  (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// jsdom ships no matchMedia either, and the shell reads one to decide between
// its two-column and single-column layouts. Report "no match", i.e. the wide
// layout — the branch these tests are written against.
if (typeof window.matchMedia !== "function") {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false
  })) as typeof window.matchMedia;
}

// React's act() expects this flag so it doesn't warn about a non-act environment.
const env = globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean };
env.IS_REACT_ACT_ENVIRONMENT = true;

const mounts: { root: Root; container: HTMLDivElement }[] = [];

/** Mount a React node into a fresh jsdom container, flushing effects via act.
 *
 *  Wrapped in `TooltipProvider` because the real app is (see `App.tsx`): every
 *  `IconButton` carries the app tooltip, and Radix throws without a provider
 *  above it. */
export function render(node: ReactNode): HTMLDivElement {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  mounts.push({ root, container });
  act(() => {
    root.render(<TooltipProvider>{node}</TooltipProvider>);
  });
  return container;
}

export function fireClick(el: Element): void {
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

export function fireKey(el: Element | Document, key: string, init: KeyboardEventInit = {}): void {
  act(() => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
  });
}

export function fireInput(
  el: HTMLInputElement | HTMLTextAreaElement,
  value: string
): void {
  act(() => {
    // React's controlled-input value tracker ignores a direct `.value` write;
    // go through the native prototype setter so onChange actually fires.
    const proto =
      el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
    setter?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Flush pending microtasks/effects (e.g. an async click handler) via act. */
export async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
  });
}

afterEach(() => {
  for (const m of mounts) {
    act(() => {
      m.root.unmount();
    });
    m.container.remove();
  }
  mounts.length = 0;
  vi.clearAllMocks();
});
