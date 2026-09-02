import type { Task } from "../../../../types";
import type { ChatMessage } from "../types";
import { pruneLog, type TriggerLog, type TriggerSwitches } from "./triggerLog";
import type { RunningTask, TriggerContext } from "./types";

/**
 * The impure world, flattened into plain data.
 *
 * `useAgentTriggers` reads the live stores and hands the result here; this
 * function does every derivation the gates rely on (what's open, what's behind,
 * how long the timer has been going, when anything last happened) and nothing
 * else. Keeping it separate from the hook is what makes those derivations
 * testable without React, a database, or a clock.
 */
export type TriggerSources = {
  now: Date;
  today: string;
  allTasks: Task[];
  /** Focus sessions recorded today. */
  todayEntryCount: number;
  todayTimelineEvents: { occurred_at: string }[];
  todayRestSessions: { start_at: string; end_at: string | null }[];
  messages: ChatMessage[];
  activeEntry: { task_id: string; start_at: string } | null;
  activeTask: Task | null;
  /** Seconds already banked per task from closed entries. */
  closedTaskDurations: Record<string, number>;
  hasKey: boolean;
  agentBusy: boolean;
  enabled: TriggerSwitches;
  dailyCap: number;
  debrief: { enabled: boolean; time: string; alreadyGenerated: boolean };
  log: TriggerLog;
};

function isOpen(task: Task): boolean {
  return task.status !== "done" && task.status !== "dropped";
}

/** Unfinished tasks due today. Backlog (no due date) is not "today's work". */
export function countOpenToday(tasks: Task[], today: string): number {
  return tasks.filter((task) => isOpen(task) && task.due_date === today).length;
}

/** Unfinished tasks whose day has already passed — the work left behind. */
export function countOverdue(tasks: Task[], today: string): number {
  return tasks.filter((task) => isOpen(task) && task.due_date !== null && task.due_date < today).length;
}

/**
 * The running focus session as the `overrun` gate wants it. Elapsed time counts
 * the *whole* task (banked plus the open entry), because a task paused and
 * resumed three times has still consumed all of it against one estimate.
 */
export function runningTaskFrom(sources: TriggerSources): RunningTask | null {
  const entry = sources.activeEntry;
  const task = sources.activeTask;
  if (!entry || !task || task.id !== entry.task_id) return null;
  const started = Date.parse(entry.start_at);
  const openSeconds = Number.isNaN(started)
    ? 0
    : Math.max(0, (sources.now.getTime() - started) / 1000);
  const bankedSeconds = sources.closedTaskDurations[task.id] ?? 0;
  return {
    taskId: task.id,
    title: task.title,
    elapsedMinutes: (bankedSeconds + openSeconds) / 60,
    estimatedMinutes: task.estimated_minutes
  };
}

/**
 * When anything last happened — a lifecycle event, a break, or a line of
 * conversation. This is the anchor `idle_drift` measures from, so it has to
 * count everything a person would consider "I was doing something", not just
 * task events.
 */
export function lastActivityAt(sources: TriggerSources): string | null {
  const stamps: string[] = [
    ...sources.todayTimelineEvents.map((event) => event.occurred_at),
    ...sources.todayRestSessions.flatMap((rest) => [rest.start_at, ...(rest.end_at ? [rest.end_at] : [])]),
    ...sources.messages.map((message) => message.createdAt)
  ];
  // An open focus session is ongoing activity, not a stale timestamp.
  if (sources.activeEntry) stamps.push(sources.activeEntry.start_at);

  let best: string | null = null;
  let bestTime = Number.NEGATIVE_INFINITY;
  for (const stamp of stamps) {
    const time = Date.parse(stamp);
    if (Number.isNaN(time) || time > sources.now.getTime()) continue; // ignore junk / future stamps
    if (time > bestTime) {
      bestTime = time;
      best = stamp;
    }
  }
  return best;
}

export function buildTriggerContext(sources: TriggerSources): TriggerContext {
  const log = pruneLog(sources.log, sources.today);
  return {
    now: sources.now,
    today: sources.today,
    enabled: sources.enabled,
    hasKey: sources.hasKey,
    agentBusy: sources.agentBusy,
    openTaskCount: countOpenToday(sources.allTasks, sources.today),
    overdueTaskCount: countOverdue(sources.allTasks, sources.today),
    todayEntryCount: sources.todayEntryCount,
    running: runningTaskFrom(sources),
    lastActivityAt: lastActivityAt(sources),
    lastSeenDate: log.seenDate,
    debrief: sources.debrief,
    firedKeys: log.keys,
    firedToday: log.keys.length,
    dailyCap: sources.dailyCap
  };
}
