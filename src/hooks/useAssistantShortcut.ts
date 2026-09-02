import { useEffect } from "react";
import { useUiStore } from "../stores/uiStore";

/** Marks the assistant composer's textarea so the shortcut can find it without
 *  threading a ref through the shell. */
export const COMPOSER_FOCUS_ATTR = "data-assistant-composer";

/**
 * Cmd/Ctrl+J — **go to the conversation**.
 *
 * It used to toggle the assistant open and closed, back when the agent was a
 * panel with an open state. It is a column of the shell now, so the useful
 * meaning of the shortcut is "put me in it": expand the Thread if it was
 * collapsed, bring it forward in single-column mode, and drop the caret in the
 * composer. That also makes it the guaranteed way back — there is no launcher
 * to hunt for any more, and a shortcut that could *hide* the main surface would
 * be a trap rather than an escape hatch.
 *
 * In-app only (a window keydown listener) — intentionally not an OS-level
 * global shortcut, to avoid colliding with the quick-add global registration.
 */
/**
 * Put the caret in the conversation, expanding it if it was collapsed.
 *
 * One implementation, two callers: this shortcut and `AgentBar`'s always-ready
 * input row. They must not drift — the bar *is* the visible affordance for the
 * shortcut.
 */
export function focusConversation(): void {
  const ui = useUiStore.getState();
  ui.openAssistant();
  ui.setShellPane("thread");
  // Next frame: in single-column mode the composer may not be mounted yet.
  requestAnimationFrame(() => {
    document
      .querySelector<HTMLTextAreaElement>(`[${COMPOSER_FOCUS_ATTR}]`)
      ?.focus();
  });
}

export function useAssistantShortcut() {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === "j"
      ) {
        event.preventDefault();
        focusConversation();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
