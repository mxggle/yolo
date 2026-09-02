import { useEffect, useRef } from "react";
import { useUiStore } from "../stores/uiStore";

/**
 * Wire a task card to the transient "a change just landed" highlight. When the
 * assistant applies a change to this task, the card scrolls into view and the
 * returned `highlighted` flag drives a flash style. Works on any page that
 * renders the task (Today, Backlog, …).
 */
export function useTaskHighlight<T extends HTMLElement>(taskId: string) {
  // Two channels feed this: a single applied change (`highlightedTaskId`) and a
  // whole turn's worth of them from a ViewIntent (`highlightedTaskIds`). The
  // selector returns a boolean, so subscribing to both stays render-cheap.
  const highlighted = useUiStore(
    (state) =>
      state.highlightedTaskId === taskId || state.highlightedTaskIds.includes(taskId)
  );
  const ref = useRef<T>(null);

  useEffect(() => {
    if (highlighted) {
      ref.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [highlighted]);

  return { ref, highlighted };
}
