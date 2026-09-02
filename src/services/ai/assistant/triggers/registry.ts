import { TRIGGER_PERMISSION_CEILING } from "../agentTools/origin";
import { eveningDebriefTrigger } from "./eveningDebrief";
import { idleDriftTrigger } from "./idleDrift";
import { morningBriefTrigger } from "./morningBrief";
import { overrunTrigger } from "./overrun";
import { rolloverTrigger } from "./rollover";
import type { AgentTrigger, TriggerContext, TriggerDecision, TriggerId } from "./types";

/**
 * Evaluation order = priority. At most one trigger fires per tick, so this is
 * the answer to "if two are true at the same instant, which one speaks?".
 * Time-critical and in-the-moment first; openers next; the softest last.
 */
export const TRIGGERS: readonly AgentTrigger[] = [
  overrunTrigger,
  eveningDebriefTrigger,
  rolloverTrigger,
  morningBriefTrigger,
  idleDriftTrigger
] as const;

export const DEFAULT_TRIGGER_DAILY_CAP = 3;

export function triggerById(id: TriggerId): AgentTrigger | undefined {
  return TRIGGERS.find((trigger) => trigger.id === id);
}

/** A fired trigger, with the id kept — the run lane needs it to pick the effect
 *  (four run an agent turn; `evening_debrief` writes a debrief row). */
export type FiringTrigger = {
  id: TriggerId;
  decision: Extract<TriggerDecision, { fire: true }>;
};

/**
 * The whole trigger policy, as one pure function: which trigger — if any —
 * gets to speak right now.
 *
 * Three global refusals come before any gate runs (no key, agent busy, daily
 * cap reached), then gates are asked in priority order and the first one that
 * fires an *unseen* occasion wins. Being pure is the point: "did it nag?" is a
 * question a test can answer without a clock, a store or a provider.
 *
 * The returned `ceiling` is re-stamped here even though every gate already sets
 * it. That is deliberate belt-and-braces on invariant 11 — a future gate that
 * forgets, or gets it wrong, still cannot hand back a ceiling above `ask`.
 */
export function selectFiringTrigger(
  ctx: TriggerContext,
  triggers: readonly AgentTrigger[] = TRIGGERS
): FiringTrigger | { fired: null; why: string } {
  if (!ctx.hasKey) return { fired: null, why: "no provider key configured" };
  if (ctx.agentBusy) return { fired: null, why: "the assistant is already busy" };
  if (ctx.firedToday >= ctx.dailyCap) {
    return { fired: null, why: `daily cap reached (${ctx.firedToday}/${ctx.dailyCap})` };
  }

  const reasons: string[] = [];
  for (const trigger of triggers) {
    if (!ctx.enabled[trigger.id]) {
      reasons.push(`${trigger.id}: off`);
      continue;
    }
    let decision: TriggerDecision;
    try {
      decision = trigger.evaluate(ctx);
    } catch {
      // Invariant 13's discipline: one broken gate must never take down the
      // trigger layer, let alone the app.
      reasons.push(`${trigger.id}: threw`);
      continue;
    }
    if (!decision.fire) {
      reasons.push(`${trigger.id}: ${decision.why}`);
      continue;
    }
    if (ctx.firedKeys.includes(decision.dedupeKey)) {
      reasons.push(`${trigger.id}: already fired`);
      continue;
    }
    return { id: trigger.id, decision: { ...decision, ceiling: TRIGGER_PERMISSION_CEILING } };
  }

  return { fired: null, why: reasons.join("; ") || "no triggers enabled" };
}

export function isFiring(result: ReturnType<typeof selectFiringTrigger>): result is FiringTrigger {
  return (result as FiringTrigger).decision !== undefined;
}

/** Decision-only view, for tests and for anything that doesn't care which gate won. */
export function selectTrigger(
  ctx: TriggerContext,
  triggers: readonly AgentTrigger[] = TRIGGERS
): TriggerDecision {
  const result = selectFiringTrigger(ctx, triggers);
  return isFiring(result) ? result.decision : { fire: false, why: result.why };
}
