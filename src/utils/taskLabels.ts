import type { TaskPriority } from "../types";

/**
 * One casing, one wording, everywhere.
 *
 * Today and Backlog independently grew their own copy of this map and drifted
 * (`High` on one page, `high` on the other) — which is exactly the kind of
 * thing a reader notices and a developer doesn't. It lives here so there is
 * nowhere for a second copy to hide.
 */
export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  high: "High",
  medium: "Medium",
  low: "Low"
};

/** Priority order for pickers and sorts: most urgent first. */
export const PRIORITY_ORDER: TaskPriority[] = ["high", "medium", "low"];
