import { beforeEach, describe, expect, it, vi } from "vitest";
import { useUiStore } from "./uiStore";

// ── Existing tests ──────────────────────────────────────────────────────────

describe("uiStore addToast", () => {
  beforeEach(() => {
    useUiStore.setState({ toasts: [] });
  });

  it("adds a toast", () => {
    useUiStore.getState().addToast({ kind: "error", title: "Boom", description: "bad" });
    expect(useUiStore.getState().toasts).toHaveLength(1);
  });

  it("skips an identical toast that is already visible", () => {
    const { addToast } = useUiStore.getState();
    addToast({ kind: "error", title: "Boom", description: "bad" });
    addToast({ kind: "error", title: "Boom", description: "bad" });
    expect(useUiStore.getState().toasts).toHaveLength(1);
  });

  it("still adds toasts that differ in title or description", () => {
    const { addToast } = useUiStore.getState();
    addToast({ kind: "error", title: "Boom", description: "bad" });
    addToast({ kind: "error", title: "Boom", description: "worse" });
    expect(useUiStore.getState().toasts).toHaveLength(2);
  });
});

describe("uiStore confirm", () => {
  beforeEach(() => {
    useUiStore.setState({ confirmRequest: null });
  });

  it("opens a confirm request and resolves true when confirmed", async () => {
    const promise = useUiStore.getState().confirm("Delete this?");

    const request = useUiStore.getState().confirmRequest;
    expect(request).not.toBeNull();
    expect(request?.message).toBe("Delete this?");

    useUiStore.getState().resolveConfirm(true);

    await expect(promise).resolves.toBe(true);
    expect(useUiStore.getState().confirmRequest).toBeNull();
  });

  it("resolves false when cancelled", async () => {
    const promise = useUiStore.getState().confirm({ message: "Drop?", danger: true });
    useUiStore.getState().resolveConfirm(false);

    await expect(promise).resolves.toBe(false);
    expect(useUiStore.getState().confirmRequest).toBeNull();
  });

  it("cancels an in-flight request when a new one replaces it", async () => {
    const first = useUiStore.getState().confirm("First");
    const second = useUiStore.getState().confirm("Second");

    await expect(first).resolves.toBe(false);
    expect(useUiStore.getState().confirmRequest?.message).toBe("Second");

    useUiStore.getState().resolveConfirm(true);
    await expect(second).resolves.toBe(true);
  });
});

// ── New: sidebar collapse ───────────────────────────────────────────────────

describe("uiStore sidebarCollapsed", () => {
  beforeEach(() => {
    useUiStore.setState({ sidebarCollapsed: false });
  });

  it("starts collapsed=false by default (after reset)", () => {
    expect(useUiStore.getState().sidebarCollapsed).toBe(false);
  });

  it("toggleSidebar flips the collapsed state", () => {
    useUiStore.getState().toggleSidebar();
    expect(useUiStore.getState().sidebarCollapsed).toBe(true);

    useUiStore.getState().toggleSidebar();
    expect(useUiStore.getState().sidebarCollapsed).toBe(false);
  });
});

// ── New: today summary expand/collapse ──────────────────────────────────────

describe("uiStore todaySummaryExpanded", () => {
  beforeEach(() => {
    useUiStore.setState({ todaySummaryExpanded: false });
  });

  it("starts collapsed=false by default (after reset)", () => {
    expect(useUiStore.getState().todaySummaryExpanded).toBe(false);
  });

  it("toggleTodaySummary flips the expanded state", () => {
    useUiStore.getState().toggleTodaySummary();
    expect(useUiStore.getState().todaySummaryExpanded).toBe(true);

    useUiStore.getState().toggleTodaySummary();
    expect(useUiStore.getState().todaySummaryExpanded).toBe(false);
  });
});

describe("assistant panel state", () => {
  beforeEach(() => {
    useUiStore.getState().closeAssistant();
  });

  it("toggles and sets the thread open (W1: unset defaults to open)", () => {
    expect(useUiStore.getState().assistantOpen).toBe(false);
    useUiStore.getState().toggleAssistant();
    expect(useUiStore.getState().assistantOpen).toBe(true);
    useUiStore.getState().closeAssistant();
    expect(useUiStore.getState().assistantOpen).toBe(false);
    useUiStore.getState().openAssistant();
    expect(useUiStore.getState().assistantOpen).toBe(true);
    useUiStore.getState().closeAssistant();
  });

  it("persists open state to localStorage", () => {
    useUiStore.getState().openAssistant();
    expect(localStorage.getItem("fl:assistantOpen")).toBe("true");
    useUiStore.getState().closeAssistant();
    expect(localStorage.getItem("fl:assistantOpen")).toBe("false");
  });
});

describe("assistant dock width", () => {
  it("clamps width within the usable range", () => {
    useUiStore.getState().setAssistantWidth(10_000);
    expect(useUiStore.getState().assistantWidth).toBe(640);
    useUiStore.getState().setAssistantWidth(10);
    expect(useUiStore.getState().assistantWidth).toBe(360);
  });

  it("rounds and persists a width inside the range", () => {
    useUiStore.getState().setAssistantWidth(480.6);
    expect(useUiStore.getState().assistantWidth).toBe(481);
    expect(localStorage.getItem("fl:assistantWidth")).toBe("481");
  });

  it("falls back to the default on a non-finite width", () => {
    useUiStore.getState().setAssistantWidth(Number.NaN);
    expect(useUiStore.getState().assistantWidth).toBe(420);
  });
});

describe("task highlight", () => {
  beforeEach(() => {
    useUiStore.getState().clearHighlightedTask();
  });

  it("sets and clears the highlighted task", () => {
    expect(useUiStore.getState().highlightedTaskId).toBeNull();
    useUiStore.getState().highlightTask("task-1");
    expect(useUiStore.getState().highlightedTaskId).toBe("task-1");
    useUiStore.getState().clearHighlightedTask();
    expect(useUiStore.getState().highlightedTaskId).toBeNull();
  });

  it("auto-clears the highlight after a delay", () => {
    vi.useFakeTimers();
    try {
      useUiStore.getState().highlightTask("task-2");
      expect(useUiStore.getState().highlightedTaskId).toBe("task-2");
      vi.advanceTimersByTime(2500);
      expect(useUiStore.getState().highlightedTaskId).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("canvas steering (W2)", () => {
  const intent = {
    route: "backlog" as const,
    highlight: ["task-9"],
    reason: "moved 1 task to the backlog"
  };

  beforeEach(() => {
    useUiStore.setState({
      viewIntent: null,
      lastManualCanvasChangeAt: null,
      requestedRoute: null,
      shellPane: "thread",
      highlightedTaskIds: [],
      highlightedTaskId: null
    });
  });

  it("does nothing at all for a null intent", () => {
    useUiStore.getState().applyViewIntent(null);
    expect(useUiStore.getState().viewIntent).toBeNull();
    expect(useUiStore.getState().requestedRoute).toBeNull();
  });

  it("moves the canvas, brings it forward, and flashes the tasks", () => {
    useUiStore.getState().applyViewIntent(intent);
    const state = useUiStore.getState();
    expect(state.requestedRoute).toBe("backlog");
    expect(state.shellPane).toBe("canvas");
    expect(state.highlightedTaskIds).toEqual(["task-9"]);
    expect(state.viewIntent?.reason).toBe("moved 1 task to the backlog");
  });

  it("clears the marker after a couple of seconds, leaving the canvas where it went", () => {
    vi.useFakeTimers();
    try {
      useUiStore.getState().applyViewIntent(intent);
      expect(useUiStore.getState().viewIntent).not.toBeNull();
      vi.advanceTimersByTime(2500);
      expect(useUiStore.getState().viewIntent).toBeNull();
      expect(useUiStore.getState().requestedRoute).toBe("backlog");
    } finally {
      vi.useRealTimers();
    }
  });

  it("never takes the wheel within 60s of a hand-driven canvas change", () => {
    useUiStore.getState().noteManualCanvasChange();
    useUiStore.getState().applyViewIntent(intent);
    expect(useUiStore.getState().viewIntent).toBeNull();
    expect(useUiStore.getState().requestedRoute).toBeNull();
    expect(useUiStore.getState().shellPane).toBe("thread");
  });

  it("steers again once the suppression window has passed", () => {
    useUiStore.setState({ lastManualCanvasChangeAt: Date.now() - 61_000 });
    useUiStore.getState().applyViewIntent(intent);
    expect(useUiStore.getState().requestedRoute).toBe("backlog");
  });

  it("a hand-driven requestRoute suppresses the next steer, like sidebar nav", () => {
    // Today's "My Day" button, the scheduled-debrief toast, the tray menu, and
    // the assistant's "Open AI settings" links all navigate through
    // requestRoute. An agent steer landing right after one of those must not
    // yank the canvas off the page the user just asked for.
    useUiStore.getState().requestRoute("my-day");
    expect(useUiStore.getState().requestedRoute).toBe("my-day");
    expect(useUiStore.getState().shellPane).toBe("canvas");

    useUiStore.getState().applyViewIntent(intent);
    expect(useUiStore.getState().viewIntent).toBeNull();
    expect(useUiStore.getState().requestedRoute).toBe("my-day");
  });

  it("steers normally once the window after a requestRoute has passed", () => {
    useUiStore.getState().requestRoute("my-day");
    useUiStore.getState().clearRequestedRoute();
    useUiStore.setState({ lastManualCanvasChangeAt: Date.now() - 61_000 });
    useUiStore.getState().applyViewIntent(intent);
    expect(useUiStore.getState().requestedRoute).toBe("backlog");
  });

  it("highlightTasks with no ids clears rather than lighting everything", () => {
    useUiStore.getState().highlightTasks(["a", "b"]);
    expect(useUiStore.getState().highlightedTaskIds).toEqual(["a", "b"]);
    useUiStore.getState().highlightTasks([]);
    expect(useUiStore.getState().highlightedTaskIds).toEqual([]);
  });
});
