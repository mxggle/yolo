import { TRIGGER_PERMISSION_CEILING } from "../agentTools/origin";
import { morningBriefKey, rolloverKey } from "./keys";
import type { AgentTrigger, TriggerDecision } from "./types";

export const MORNING_START_HOUR = 4;
export const MORNING_END_HOUR = 12;

/**
 * **morning_brief** — the day's opening line, once, in the morning.
 *
 * It stands down when `rollover` already fired today: both open the day, and
 * two openings is exactly the nagging the dedupe/cap machinery exists to
 * prevent. Reading another gate's key (rather than its module) keeps this a
 * pure string comparison and avoids an import cycle.
 */
export const morningBriefTrigger: AgentTrigger = {
  id: "morning_brief",
  evaluate(ctx): TriggerDecision {
    const hour = ctx.now.getHours();
    if (hour < MORNING_START_HOUR || hour >= MORNING_END_HOUR) {
      return { fire: false, why: "not the morning" };
    }
    if (ctx.openTaskCount <= 0 && ctx.overdueTaskCount <= 0) {
      return { fire: false, why: "nothing scheduled to brief on" };
    }
    if (ctx.firedKeys.includes(rolloverKey(ctx.today))) {
      return { fire: false, why: "rollover already opened the day" };
    }

    return {
      fire: true,
      label: "Morning brief",
      dedupeKey: morningBriefKey(ctx.today),
      ceiling: TRIGGER_PERMISSION_CEILING,
      prompt:
        `Good morning — give me a short brief on today (${ctx.today}): what's on, what looks ` +
        `heavy against the time available, and the one thing worth starting first. Keep it to a ` +
        `few lines. If you'd change the plan, propose the change rather than making it.`
    };
  }
};
