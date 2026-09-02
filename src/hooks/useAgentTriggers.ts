import { useEffect, useRef } from "react";
import { debriefRepository } from "../db/debriefRepository";
import { hasAiKey } from "../services/ai/aiClient";
import { runTodayDebrief } from "../services/ai/debriefRunner";
import { buildTriggerContext } from "../services/ai/assistant/triggers/context";
import { shouldNotifyForTrigger } from "../services/ai/assistant/triggers/notify";
import { isFiring, selectFiringTrigger } from "../services/ai/assistant/triggers/registry";
import {
  appendFired,
  markSeen,
  normalizeTriggerSwitches,
  readTriggerLog,
  writeTriggerLog
} from "../services/ai/assistant/triggers/triggerLog";
import type { FiringTrigger } from "../services/ai/assistant/triggers/registry";
import { useAssistantStore } from "../stores/assistantStore";
import { useRestStore } from "../stores/restStore";
import { useSettingsStore } from "../stores/settingsStore";
import { useTaskStore } from "../stores/taskStore";
import { useUiStore } from "../stores/uiStore";
import { toDateKey } from "../utils/date";

const CHECK_INTERVAL_MS = 30_000;

/**
 * The agent's trigger lane (W7, docs/agent-first-plan.md §3).
 *
 * One timer, one gate registry, one place that remembers what already spoke.
 * The old `useDebriefSchedule` is **folded in** here rather than left running
 * beside it: `evening_debrief` is now a gate like the other four, and the only
 * thing that stayed behind in `debriefRunner` is the effect it triggers.
 *
 * Everything that decides is pure and lives in `assistant/triggers/`; this hook
 * only supplies facts, dispatches the effect, and records what fired. It is
 * wrapped so that a failure here can never reach a user-initiated turn or the
 * app itself — the same discipline as memory, skills, and compaction.
 */
export function useAgentTriggers(): void {
  const runningRef = useRef(false);

  useEffect(() => {
    async function check() {
      if (runningRef.current) return;

      const settings = useSettingsStore.getState().settings;
      const taskState = useTaskStore.getState();
      if (!taskState.initialized) return;

      const now = new Date();
      const today = toDateKey(now);
      const assistant = useAssistantStore.getState();
      const hasKey = hasAiKey(settings);
      const agentBusy = assistant.status === "thinking" || assistant.status === "streaming";

      // The debrief's own "did today already get one?" check needs the database,
      // so it is resolved before the gate rather than inside it — the gate stays
      // pure and simply reads the answer.
      let debriefAlreadyGenerated = false;
      if (settings.debriefAutoEnabled && hasKey) {
        try {
          debriefAlreadyGenerated = Boolean(await debriefRepository.getForDate(today));
        } catch {
          // Unknown means "assume written": a failing read must not cause a
          // duplicate debrief that overwrites a manual one.
          debriefAlreadyGenerated = true;
        }
      }

      const log = readTriggerLog();
      const ctx = buildTriggerContext({
        now,
        today,
        allTasks: taskState.allTasks,
        todayEntryCount: taskState.todayEntries.length,
        todayTimelineEvents: taskState.todayTimelineEvents,
        todayRestSessions: useRestStore.getState().todayRestSessions,
        messages: assistant.messages,
        activeEntry: taskState.activeEntry,
        activeTask: taskState.activeTask,
        closedTaskDurations: taskState.closedTaskDurations,
        hasKey,
        agentBusy,
        enabled: normalizeTriggerSwitches(settings.agentTriggers),
        dailyCap: Math.max(0, Math.round(settings.agentTriggerDailyCap)),
        debrief: {
          enabled: settings.debriefAutoEnabled,
          time: settings.debriefAutoTime,
          alreadyGenerated: debriefAlreadyGenerated
        },
        log
      });

      const result = selectFiringTrigger(ctx);

      // Remember that this day was evaluated only once the layer was actually
      // in a position to act. Bumping it on a tick that could not decide would
      // silently consume the one-time `rollover` occasion.
      if (hasKey && !agentBusy) writeTriggerLog(markSeen(log, today));

      if (!isFiring(result)) return;

      runningRef.current = true;
      // Spend the budget *before* running: an in-flight run that a second tick
      // can't see is exactly how a trigger fires twice.
      writeTriggerLog(appendFired(markSeen(log, today), today, result.decision.dedupeKey));
      try {
        await dispatch(result);
      } catch (error) {
        console.error("Agent trigger failed", error);
      } finally {
        runningRef.current = false;
      }
    }

    function tick() {
      // Invariant 13's discipline, applied to triggers: a gate or a store read
      // throwing must never break the app or a user-initiated turn.
      void check().catch((error) => console.error("Agent trigger check failed", error));
    }

    tick();
    const interval = window.setInterval(tick, CHECK_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, []);
}

/**
 * Run the effect for a fired trigger.
 *
 * Four of the five are a normal agent turn with `origin: "trigger"`. The fifth
 * keeps the debrief's existing effect — it writes a `daily_debriefs` row the My
 * Day page reads, which a chat message could not replace. Only the *decision*
 * was folded into the trigger layer, not the artifact.
 */
async function dispatch(fired: FiringTrigger): Promise<void> {
  if (fired.id === "evening_debrief") {
    await runDebriefEffect(fired.decision.label);
    return;
  }
  await useAssistantStore.getState().runTrigger(fired.decision);
}

async function runDebriefEffect(label: string): Promise<void> {
  const ui = useUiStore.getState();
  try {
    await runTodayDebrief(new Date());
  } catch (error) {
    console.error("Scheduled debrief failed", error);
    ui.addToast({
      kind: "error",
      title: "Scheduled debrief failed",
      description: error instanceof Error ? error.message : "Unknown AI error"
    });
    return;
  }

  // Same rule as an agent-initiated message: it may land, but during Zen focus
  // or a break it may not come and get you.
  const mayNotify = shouldNotifyForTrigger({
    focusZen: ui.focusZen,
    restZen: ui.restZen,
    resting: Boolean(useRestStore.getState().rest)
  });
  if (!mayNotify) return;

  ui.addToast({
    kind: "success",
    title: label,
    description: "A short read on where today actually went.",
    durationMs: 15_000,
    actions: [
      {
        label: "View",
        variant: "primary",
        onClick: () => useUiStore.getState().requestRoute("my-day")
      }
    ]
  });
}
