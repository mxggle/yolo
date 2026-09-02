import { TRIGGER_PERMISSION_CEILING } from "../agentTools/origin";
import { overrunKey } from "./keys";
import type { AgentTrigger, TriggerDecision } from "./types";

/** How far past its estimate a running task has to go before it's worth saying. */
export const OVERRUN_FACTOR = 1.5;

/**
 * **overrun** — the running timer has passed 1.5x its own estimate.
 *
 * The most honest moment this product has: the estimate and the clock disagree,
 * right now, while there is still something to do about it. No time window —
 * a running timer means the user is here.
 */
export const overrunTrigger: AgentTrigger = {
  id: "overrun",
  evaluate(ctx): TriggerDecision {
    const running = ctx.running;
    if (!running) return { fire: false, why: "no timer running" };
    const estimate = running.estimatedMinutes;
    if (estimate === null || estimate <= 0) return { fire: false, why: "task has no estimate" };

    const threshold = estimate * OVERRUN_FACTOR;
    if (running.elapsedMinutes < threshold) {
      return { fire: false, why: "still within 1.5x the estimate" };
    }

    const elapsed = Math.round(running.elapsedMinutes);
    return {
      fire: true,
      label: "Running long",
      dedupeKey: overrunKey(ctx.today, running.taskId),
      ceiling: TRIGGER_PERMISSION_CEILING,
      prompt:
        `"${running.title}" has been running ${elapsed} minutes against a ${estimate}-minute ` +
        `estimate. Say that plainly in one or two lines and offer the choice: keep going, split ` +
        `what's left into a follow-up, or stop here. Propose any change — don't apply it.`
    };
  }
};
