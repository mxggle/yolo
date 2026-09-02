import { create } from "zustand";
import type { ViewIntent } from "../services/ai/assistant/viewIntent";
import { createId } from "../utils/id";

export type ToastKind = "info" | "success" | "error";

export type ToastAction = {
  label: string;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  onClick: () => void | Promise<unknown>;
};

export type ToastMessage = {
  id: string;
  kind: ToastKind;
  title: string;
  description?: string;
  actions?: ToastAction[];
  /** Set by addToast; used to time-box duplicate suppression. */
  createdAt?: number;
};

export type ConfirmOptions = {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};

export type ConfirmRequest = ConfirmOptions & {
  id: string;
  resolve: (confirmed: boolean) => void;
};

// ── localStorage persistence helpers ────────────────────────────────────────

const STORAGE_SIDEBAR = "fl:sidebarCollapsed";
const STORAGE_SUMMARY_EXPANDED = "fl:todaySummaryExpanded";
const STORAGE_ASSISTANT_OPEN = "fl:assistantOpen";
const STORAGE_ASSISTANT_WIDTH = "fl:assistantWidth";

// The assistant is a docked rail that reflows the main content, so its width is
// user-tunable within a range that keeps both the chat and the task list usable.
export const ASSISTANT_MIN_WIDTH = 360;
export const ASSISTANT_MAX_WIDTH = 640;
export const ASSISTANT_DEFAULT_WIDTH = 420;

function clampAssistantWidth(value: number): number {
  if (!Number.isFinite(value)) return ASSISTANT_DEFAULT_WIDTH;
  return Math.min(ASSISTANT_MAX_WIDTH, Math.max(ASSISTANT_MIN_WIDTH, Math.round(value)));
}

function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_SIDEBAR) === "true";
  } catch {
    return false;
  }
}

/**
 * The Thread column is open by default (W1): the conversation is the main
 * surface, so it has to be there on first paint after a cold start, not behind
 * an "open" gesture. An explicit user choice still wins — only the *unset*
 * default changed, so anyone who collapsed it keeps it collapsed.
 */
/**
 * The Thread column starts collapsed.
 *
 * Not a demotion of the agent — the opposite of how it reads. Yolo's rhythm is
 * *plan the day, run one focus, review the truth*, and the middle beat is most
 * of the day: the task list and the running timer are what a person looks at
 * dozens of times, the conversation a handful. A permanently docked 420px
 * column paid the most-used surface's width to the least-frequent one.
 *
 * What stays permanent is the agent's **reach**, not its footprint: `AgentBar`
 * keeps an always-ready input on the canvas for ~44px, so there is no launcher
 * to hunt for and no "open the assistant" ceremony. An explicit choice still
 * wins — only the unset default changed.
 */
function readAssistantOpen(): boolean {
  try {
    return localStorage.getItem(STORAGE_ASSISTANT_OPEN) === "true";
  } catch {
    return false;
  }
}

function readAssistantWidth(): number {
  try {
    const raw = localStorage.getItem(STORAGE_ASSISTANT_WIDTH);
    return raw ? clampAssistantWidth(Number(raw)) : ASSISTANT_DEFAULT_WIDTH;
  } catch {
    return ASSISTANT_DEFAULT_WIDTH;
  }
}

function writeAssistantOpen(value: boolean): void {
  try {
    localStorage.setItem(STORAGE_ASSISTANT_OPEN, String(value));
  } catch {
    // ignore
  }
}

function writeAssistantWidth(value: number): void {
  try {
    localStorage.setItem(STORAGE_ASSISTANT_WIDTH, String(value));
  } catch {
    // ignore
  }
}

function readSummaryExpanded(): boolean {
  try {
    return localStorage.getItem(STORAGE_SUMMARY_EXPANDED) === "true";
  } catch {
    return false;
  }
}

function writeSidebarCollapsed(value: boolean): void {
  try {
    localStorage.setItem(STORAGE_SIDEBAR, String(value));
  } catch {
    // ignore
  }
}

function writeSummaryExpanded(value: boolean): void {
  try {
    localStorage.setItem(STORAGE_SUMMARY_EXPANDED, String(value));
  } catch {
    // ignore
  }
}

// How long the "change just landed" highlight stays lit before auto-clearing.
const TASK_HIGHLIGHT_MS = 2200;
let highlightTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * How long an auto-steer stays suppressed after the user moves the canvas by
 * hand. Never take the wheel from someone who is reading something — a minute
 * is long enough to finish a thought, short enough that the next request still
 * lands where it should.
 */
export const VIEW_INTENT_SUPPRESSION_MS = 60_000;

/** How long the "agent switched" marker stays on screen. */
export const VIEW_INTENT_MARKER_MS = 2000;

let viewIntentTimer: ReturnType<typeof setTimeout> | undefined;

// ── Store type ───────────────────────────────────────────────────────────────

type UiState = {
  // Existing API (unchanged)
  quickAddOpen: boolean;
  toasts: ToastMessage[];
  confirmRequest: ConfirmRequest | null;
  openQuickAdd: () => void;
  closeQuickAdd: () => void;
  addToast: (
    toast: Omit<ToastMessage, "id"> & { durationMs?: number }
  ) => string | undefined;
  dismissToast: (id: string) => void;
  dismissAllToasts: () => void;
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
  resolveConfirm: (confirmed: boolean) => void;

  // New: layout collapse state.
  //
  // `todayPanes` is gone with W5: Focus became the shell's NowBar, the Log
  // moved into the thread, and a single remaining region has nothing to
  // collapse against. The keys were dead the moment the second pane left, and
  // dead layout state that still persists to localStorage is how a store rots.
  sidebarCollapsed: boolean;
  todaySummaryExpanded: boolean;
  toggleSidebar: () => void;
  toggleTodaySummary: () => void;

  // Focus zen mode — fills the whole app with just the focus stage. Ephemeral
  // (not persisted): reopening the app should never start trapped in zen.
  focusZen: boolean;
  setFocusZen: (value: boolean) => void;
  toggleFocusZen: () => void;

  // Rest zen mode — the fullscreen counterpart for a break, mirroring focus
  // zen: `restZen` toggles the fullscreen rest overlay independently of whether
  // a rest is running, so minimizing drops back to a rest card without ending
  // the break. Ephemeral for the same reason as `focusZen`.
  restZen: boolean;
  setRestZen: (value: boolean) => void;
  toggleRestZen: () => void;

  // Yolo Assistant docked rail. Open state + width persist, so the workspace
  // layout the user set up is restored on relaunch (like an IDE side panel).
  assistantOpen: boolean;
  assistantWidth: number;
  openAssistant: () => void;
  closeAssistant: () => void;
  toggleAssistant: () => void;
  setAssistantWidth: (width: number) => void;

  // Transient "a change just landed here" highlight. The assistant sets it when
  // a proposed task change is applied, so the affected card flashes + scrolls
  // into view in the (now visible) task list. Auto-clears after a beat.
  // `highlightedTaskIds` is the same thing for a whole turn's worth of changes
  // (see ViewIntent.highlight); both feed `useTaskHighlight`.
  highlightedTaskId: string | null;
  highlightedTaskIds: string[];
  highlightTask: (taskId: string) => void;
  highlightTasks: (taskIds: string[]) => void;
  clearHighlightedTask: () => void;

  // ── Canvas steering (W2) ────────────────────────────────────────────────
  // Which pane the single-column shell is showing. Ephemeral: a narrow window
  // should start on the conversation, the same as a wide one.
  shellPane: "thread" | "canvas";
  setShellPane: (pane: "thread" | "canvas") => void;

  /** The steer the agent just performed, held only long enough to render the
   *  "agent switched" marker and announce its reason. `null` = nothing to say. */
  viewIntent: ViewIntent | null;
  /** When the user last moved the canvas themselves, for the suppression window. */
  lastManualCanvasChangeAt: number | null;
  /** Record a hand-driven canvas change (sidebar nav, pane switch). */
  noteManualCanvasChange: () => void;
  /** Apply a derived view intent. A `null` intent, or one arriving inside the
   *  suppression window, is dropped silently — staying put is the safe default. */
  applyViewIntent: (intent: ViewIntent | null) => void;
  clearViewIntent: () => void;

  // Cross-component navigation request. Components without access to App's
  // route state (the Today debrief button, the scheduled-debrief toast) set
  // this; App applies it and clears it. `null` means no pending navigation.
  requestedRoute: string | null;
  /** Ask the shell to show a route. This is the *hand-driven* channel — every
   *  caller is a control the user clicked — so it opens the same suppression
   *  window a sidebar click does. The agent never comes through here; it goes
   *  through `applyViewIntent`. */
  requestRoute: (route: string) => void;
  clearRequestedRoute: () => void;
};

export const useUiStore = create<UiState>((set) => ({
  // ── Existing state ─────────────────────────────────────────────────────────
  quickAddOpen: false,
  toasts: [],
  confirmRequest: null,

  openQuickAdd: () => set({ quickAddOpen: true }),
  closeQuickAdd: () => set({ quickAddOpen: false }),

  addToast: (toast) => {
    const { durationMs, ...message } = toast;
    // Toasts carrying actions stay until acted on or dismissed — auto-dismissing
    // a reminder the user is supposed to click defeats its purpose. Plain
    // feedback toasts keep the 5s default. Explicit durations always win.
    const resolvedDurationMs =
      durationMs ?? (message.actions?.length ? 0 : 5000);
    const now = Date.now();

    // Skip if an identical toast just appeared (prevents duplicates from
    // double-fired effects, e.g. StrictMode mounting an effect twice) — but
    // only within a short window, so a deliberate repeat (clicking "Copy"
    // twice) still gives visible feedback.
    const existing = useUiStore.getState().toasts;
    const isDuplicate = existing.some(
      (t) =>
        t.kind === message.kind &&
        t.title === message.title &&
        t.description === message.description &&
        now - (t.createdAt ?? 0) < 1000
    );
    if (isDuplicate) {
      return undefined;
    }

    const id = createId("toast");
    set((state) => ({
      toasts: [...state.toasts, { ...message, id, createdAt: now }].slice(-4)
    }));
    if (resolvedDurationMs > 0) {
      window.setTimeout(() => {
        useUiStore.getState().dismissToast(id);
      }, resolvedDurationMs);
    }
    return id;
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id)
    })),

  dismissAllToasts: () => set({ toasts: [] }),

  confirm: (options) => {
    const normalized =
      typeof options === "string" ? { message: options } : options;
    return new Promise<boolean>((resolve) => {
      set((state) => {
        // Resolve any in-flight request as cancelled before replacing it.
        state.confirmRequest?.resolve(false);
        return {
          confirmRequest: { ...normalized, id: createId("confirm"), resolve }
        };
      });
    });
  },

  resolveConfirm: (confirmed) =>
    set((state) => {
      state.confirmRequest?.resolve(confirmed);
      return { confirmRequest: null };
    }),

  // ── New: layout collapse state (hydrated from localStorage) ───────────────
  sidebarCollapsed: readSidebarCollapsed(),
  todaySummaryExpanded: readSummaryExpanded(),

  toggleSidebar: () =>
    set((state) => {
      const next = !state.sidebarCollapsed;
      writeSidebarCollapsed(next);
      return { sidebarCollapsed: next };
    }),

  toggleTodaySummary: () =>
    set((state) => {
      const next = !state.todaySummaryExpanded;
      writeSummaryExpanded(next);
      return { todaySummaryExpanded: next };
    }),

  focusZen: false,
  setFocusZen: (value) => set({ focusZen: value }),
  toggleFocusZen: () => set((state) => ({ focusZen: !state.focusZen })),

  restZen: false,
  setRestZen: (value) => set({ restZen: value }),
  toggleRestZen: () => set((state) => ({ restZen: !state.restZen })),

  assistantOpen: readAssistantOpen(),
  assistantWidth: readAssistantWidth(),
  openAssistant: () => {
    writeAssistantOpen(true);
    set({ assistantOpen: true });
  },
  closeAssistant: () => {
    writeAssistantOpen(false);
    set({ assistantOpen: false });
  },
  toggleAssistant: () =>
    set((state) => {
      const next = !state.assistantOpen;
      writeAssistantOpen(next);
      return { assistantOpen: next };
    }),
  setAssistantWidth: (width) =>
    set(() => {
      const next = clampAssistantWidth(width);
      writeAssistantWidth(next);
      return { assistantWidth: next };
    }),

  highlightedTaskId: null,
  highlightedTaskIds: [],
  highlightTask: (taskId) => {
    if (highlightTimer) clearTimeout(highlightTimer);
    set({ highlightedTaskId: taskId, highlightedTaskIds: [] });
    highlightTimer = setTimeout(() => {
      useUiStore.getState().clearHighlightedTask();
    }, TASK_HIGHLIGHT_MS);
  },
  highlightTasks: (taskIds) => {
    if (highlightTimer) clearTimeout(highlightTimer);
    if (taskIds.length === 0) {
      highlightTimer = undefined;
      set({ highlightedTaskId: null, highlightedTaskIds: [] });
      return;
    }
    set({ highlightedTaskId: null, highlightedTaskIds: taskIds });
    highlightTimer = setTimeout(() => {
      useUiStore.getState().clearHighlightedTask();
    }, TASK_HIGHLIGHT_MS);
  },
  clearHighlightedTask: () => {
    if (highlightTimer) clearTimeout(highlightTimer);
    highlightTimer = undefined;
    set({ highlightedTaskId: null, highlightedTaskIds: [] });
  },

  // Narrow windows show one pane at a time, and the one to land on is the
  // canvas — same reasoning as the collapsed Thread on a wide window
  // (invariant 14). Opening onto the conversation would reinstate exactly the
  // inversion that fix removed, just at a different width.
  shellPane: "canvas",
  setShellPane: (pane) => set({ shellPane: pane }),

  viewIntent: null,
  lastManualCanvasChangeAt: null,
  noteManualCanvasChange: () => set({ lastManualCanvasChangeAt: Date.now() }),

  applyViewIntent: (intent) => {
    if (!intent) return;
    const since = useUiStore.getState().lastManualCanvasChangeAt;
    if (since !== null && Date.now() - since < VIEW_INTENT_SUPPRESSION_MS) return;

    if (viewIntentTimer) clearTimeout(viewIntentTimer);
    // One write: move the canvas, bring it forward in single-column mode, and
    // arm the marker. `requestedRoute` is the shell's existing navigation
    // channel — App applies it and clears it, exactly as for a manual request.
    set({ viewIntent: intent, requestedRoute: intent.route, shellPane: "canvas" });
    useUiStore.getState().highlightTasks(intent.highlight);
    viewIntentTimer = setTimeout(() => {
      useUiStore.getState().clearViewIntent();
    }, VIEW_INTENT_MARKER_MS);
  },

  clearViewIntent: () => {
    if (viewIntentTimer) clearTimeout(viewIntentTimer);
    viewIntentTimer = undefined;
    set({ viewIntent: null });
  },

  requestedRoute: null,
  requestRoute: (route) =>
    // Same three effects as AppShell's sidebar nav: move the canvas, bring it
    // forward in single-column mode, and note that a person did it — otherwise
    // an agent steer arriving a beat later yanks the canvas off the page the
    // user just asked for.
    set({
      requestedRoute: route,
      shellPane: "canvas",
      lastManualCanvasChangeAt: Date.now()
    }),
  clearRequestedRoute: () => set({ requestedRoute: null })
}));
