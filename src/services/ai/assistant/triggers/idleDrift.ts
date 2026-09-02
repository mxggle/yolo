import { TRIGGER_PERMISSION_CEILING } from "../agentTools/origin";
import { idleDriftKey } from "./keys";
import { minutesSince, type AgentTrigger, type TriggerDecision } from "./types";

export const IDLE_DRIFT_MINUTES = 45;
export const IDLE_START_HOUR = 7;
export const IDLE_END_HOUR = 22;

/**
 * **idle_drift** — open work, no timer, and 45 minutes of nothing recorded.
 *
 * The narrowest gate of the five, deliberately: a quiet stretch is only drift
 * if there was something to be doing. It measures against the last recorded
 * activity, so its dedupe key changes the moment anything happens — the nudge
 * can never become a 45-minute metronome.
 */
export const idleDriftTrigger: AgentTrigger = {
  id: "idle_drift",
  evaluate(ctx): TriggerDecision {
    if (ctx.running) return { fire: false, why: "a timer is running" };
    if (ctx.openTaskCount <= 0) return { fire: false, why: "no open tasks" };

    const hour = ctx.now.getHours();
    if (hour < IDLE_START_HOUR || hour >= IDLE_END_HOUR) {
      return { fire: false, why: "outside working hours" };
    }

    const lastActivityAt = ctx.lastActivityAt;
    const idle = minutesSince(lastActivityAt, ctx.now);
    if (lastActivityAt === null || idle === null) {
      return { fire: false, why: "no activity recorded to measure against" };
    }
    if (idle < IDLE_DRIFT_MINUTES) return { fire: false, why: "recent activity" };

    return {
      fire: true,
      label: "Drifting",
      dedupeKey: idleDriftKey(ctx.today, lastActivityAt),
      ceiling: TRIGGER_PERMISSION_CEILING,
      prompt:
        `Nothing has been recorded for ${Math.round(idle)} minutes and ${ctx.openTaskCount} task` +
        `${ctx.openTaskCount === 1 ? " is" : "s are"} still open today. In one or two lines, name ` +
        `the smallest next step worth starting. Offer to start it — don't start it yourself.`
    };
  }
};
