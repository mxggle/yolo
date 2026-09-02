import { TRIGGER_PERMISSION_CEILING } from "../agentTools/origin";
import { rolloverKey } from "./keys";
import type { AgentTrigger, TriggerDecision } from "./types";

/** Outside this window an unprompted message is an intrusion, not a service. */
export const ROLLOVER_START_HOUR = 5;
export const ROLLOVER_END_HOUR = 23;

/**
 * **rollover** — a new day started and yesterday's work is still open.
 *
 * The occasion is the *day change*, not the clock: it fires on the first tick
 * after `lastSeenDate` falls behind `today`, and only when something was
 * actually left behind. With an empty backlog of overdue work there is nothing
 * to roll over, and the morning brief is the better opener.
 */
export const rolloverTrigger: AgentTrigger = {
  id: "rollover",
  evaluate(ctx): TriggerDecision {
    if (!ctx.lastSeenDate) return { fire: false, why: "no previous day recorded" };
    if (ctx.lastSeenDate >= ctx.today) return { fire: false, why: "still the same day" };
    if (ctx.overdueTaskCount <= 0) return { fire: false, why: "nothing left behind" };

    const hour = ctx.now.getHours();
    if (hour < ROLLOVER_START_HOUR || hour >= ROLLOVER_END_HOUR) {
      return { fire: false, why: "outside waking hours" };
    }

    const count = ctx.overdueTaskCount;
    return {
      fire: true,
      label: "Yesterday's leftovers",
      dedupeKey: rolloverKey(ctx.today),
      ceiling: TRIGGER_PERMISSION_CEILING,
      prompt:
        `It's a new day (${ctx.today}) and ${count} unfinished task${count === 1 ? "" : "s"} ` +
        `carried over from before today. Look at what's still open, say briefly what you'd do ` +
        `with it, and propose the reschedules or drops you'd make. Propose them — don't apply them.`
    };
  }
};
