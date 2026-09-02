import { TRIGGER_PERMISSION_CEILING } from "../agentTools/origin";
import { eveningDebriefKey } from "./keys";
import { timeOfDayOn, type AgentTrigger, type TriggerDecision } from "./types";

/**
 * **evening_debrief** — the day is over; say where it actually went.
 *
 * This is the *fold* of the old `useDebriefSchedule` mechanism: the same
 * conditions `shouldRunAutoDebrief` checked (enabled, time reached, something
 * to debrief, not already written) now live here, so there is one gate layer
 * and one scheduler instead of two. The debrief's own settings still own it —
 * turning `debriefAutoEnabled` off keeps it off, which is why upgrading to the
 * trigger layer cannot start generating debriefs for anyone who never asked.
 *
 * The *effect* is unchanged and still lives in `debriefRunner.runTodayDebrief`;
 * only the decision moved.
 */
export const eveningDebriefTrigger: AgentTrigger = {
  id: "evening_debrief",
  evaluate(ctx): TriggerDecision {
    if (!ctx.debrief.enabled) return { fire: false, why: "auto debrief is off" };
    if (ctx.debrief.alreadyGenerated) return { fire: false, why: "already written today" };
    if (ctx.todayEntryCount <= 0) return { fire: false, why: "no focus sessions to debrief" };

    const target = timeOfDayOn(ctx.debrief.time, ctx.now);
    if (!target) return { fire: false, why: "debrief time is malformed" };
    if (ctx.now.getTime() < target.getTime()) return { fire: false, why: "before the debrief time" };

    return {
      fire: true,
      label: "Daily debrief",
      dedupeKey: eveningDebriefKey(ctx.today),
      ceiling: TRIGGER_PERMISSION_CEILING,
      prompt: `Write today's debrief for ${ctx.today}.`
    };
  }
};
