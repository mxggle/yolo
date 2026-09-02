import type { PermissionLevel } from "./types";

/**
 * Who asked for this run.
 *
 * - `user` — the person typed something (or clicked Apply on a card).
 * - `trigger` — the agent spoke first: a gate in `assistant/triggers/` fired
 *   while the user was doing something else, or nothing at all.
 */
export type RunOrigin = "user" | "trigger";

/**
 * **Invariant 11 (docs/agent-first-plan.md §5): agent-initiated runs are capped
 * at `ask`.** No setting raises it. An automatic write while the user is absent
 * is a one-way door on trust — when you did not speak, the agent proposes.
 *
 * This is a *ceiling*, not a level: a user on `plan` stays on `plan` for
 * triggered runs too, because clamping must only ever reduce autonomy.
 */
export const TRIGGER_PERMISSION_CEILING: PermissionLevel = "ask";

/** How much a level permits. Only used for comparison — never persisted. */
const AUTONOMY_RANK: Record<PermissionLevel, number> = { plan: 0, ask: 1, auto: 2 };

/**
 * The level a run may actually use, given who started it. For `user` runs this
 * is the identity; for `trigger` runs it is `min(level, ask)`.
 *
 * Pure, so the ceiling can be asserted directly in a unit test rather than
 * inferred from behavior.
 */
export function effectivePermissionLevel(level: PermissionLevel, origin: RunOrigin): PermissionLevel {
  if (origin !== "trigger") return level;
  return AUTONOMY_RANK[level] > AUTONOMY_RANK[TRIGGER_PERMISSION_CEILING]
    ? TRIGGER_PERMISSION_CEILING
    : level;
}

/**
 * Whether a caller's `forceExecute` may be honored. Confirmation-card Apply
 * sets it because a human clicked; a triggered run has no such click, so the
 * flag is refused rather than trusted. Without this an agent-initiated run
 * could route around the ceiling by simply asking to bypass the gate.
 */
export function mayForceExecute(forceExecute: boolean | undefined, origin: RunOrigin): boolean {
  return forceExecute === true && origin !== "trigger";
}
