/**
 * The reminder rules: pure functions from "what the day looks like right now"
 * to "what needs the user's attention". No timers, no stores, no side effects —
 * so the whole escalation story is testable without a running app.
 *
 * The rules are written to produce **at most one reminder per task per
 * concern**, which is the fix for the pile-up: previously `start` and
 * `missed-start` were separate reminder types that could both be live for the
 * same task, and an unstarted task also collected a `planned-end` reminder on
 * top. Now lateness is a change of *wording* inside the one `start` reminder,
 * and `planned-end` only applies to a task that actually got started.
 */
import type { Task } from "../../types";
import { parseDateKey } from "../../utils/date";
import { formatDurationCompact } from "../../utils/duration";
import type { ReminderKind, ReminderSignal } from "./types";

/** How long after the planned start a task is still merely "ready", not late. */
export const START_GRACE_MINUTES = 10;

export function reminderId(dateKey: string, taskId: string, kind: ReminderKind): string {
  return `${dateKey}:${taskId}:${kind}`;
}

/** Resolve a task's `HH:MM` field against its due date. */
export function taskDateTime(task: Task, time: string | null): Date | null {
  if (!task.due_date || !time) {
    return null;
  }
  const [hours, minutes] = time.split(":").map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return null;
  }
  const value = parseDateKey(task.due_date);
  value.setHours(hours, minutes, 0, 0);
  return value;
}

function isOpen(task: Task): boolean {
  return task.status !== "done" && task.status !== "dropped";
}

function minutesBetween(from: number, to: number): number {
  return Math.round((to - from) / 60_000);
}

export type ReminderRuleInput = {
  now: Date;
  /** Today's date key; only today's plan can generate reminders. */
  todayKey: string;
  tasks: Task[];
  /** The task currently being timed, if any. */
  activeTaskId: string | null;
  /** Seconds already logged against a task, including the open entry. */
  elapsedSeconds: (taskId: string) => number;
};

/**
 * Everything that currently deserves attention, newest condition last. The
 * caller decides what to *do* about each one — these are conditions, not alerts.
 */
export function evaluateReminders(input: ReminderRuleInput): ReminderSignal[] {
  const { now, todayKey, tasks, activeTaskId, elapsedSeconds } = input;
  const nowMs = now.getTime();
  const signals: ReminderSignal[] = [];

  for (const task of tasks) {
    if (!isOpen(task) || task.due_date !== todayKey) {
      continue;
    }

    const startAt = taskDateTime(task, task.planned_start_time);
    const endAt = taskDateTime(task, task.planned_end_time);
    const started =
      task.status === "doing" || task.status === "paused" || elapsedSeconds(task.id) > 0;

    // ── Ready to start / running late ──────────────────────────────────────
    // One reminder, three voices. An unstarted task whose whole planned window
    // has passed still reports here rather than also raising `planned-end`.
    if (startAt && !started && nowMs >= startAt.getTime()) {
      const lateMinutes = minutesBetween(startAt.getTime(), nowMs);
      const windowClosed = endAt !== null && nowMs >= endAt.getTime();

      let title: string;
      let body: string;
      if (windowClosed) {
        title = "Planned window passed";
        body = `${task.planned_start_time}–${task.planned_end_time} came and went without a start.`;
      } else if (lateMinutes >= START_GRACE_MINUTES) {
        title = "Still not started";
        body = `${lateMinutes} min past the ${task.planned_start_time} start you planned.`;
      } else {
        title = "Ready to start";
        body = `Planned for ${task.planned_start_time}.`;
      }

      signals.push({
        id: reminderId(todayKey, task.id, "start"),
        kind: "start",
        taskId: task.id,
        dateKey: todayKey,
        taskTitle: task.title,
        title,
        body,
        dueAt: startAt.getTime()
      });
    }

    // ── Planned end reached ────────────────────────────────────────────────
    // Only for work that is genuinely in flight; an untouched task is already
    // covered above, and raising both is how the old system produced doubles.
    if (endAt && started && nowMs >= endAt.getTime()) {
      const overMinutes = minutesBetween(endAt.getTime(), nowMs);
      signals.push({
        id: reminderId(todayKey, task.id, "planned-end"),
        kind: "planned-end",
        taskId: task.id,
        dateKey: todayKey,
        taskTitle: task.title,
        title: task.id === activeTaskId ? "Planned time is up" : "Planned time has passed",
        body:
          overMinutes >= 1
            ? `You planned to stop at ${task.planned_end_time} — that was ${overMinutes} min ago.`
            : `You planned to stop at ${task.planned_end_time}.`,
        dueAt: endAt.getTime()
      });
    }

    // ── Over the estimate ──────────────────────────────────────────────────
    // Only while the task is the one running: an overrun you aren't currently
    // living through is history, and belongs in the debrief, not a reminder.
    if (task.id === activeTaskId && task.estimated_minutes) {
      const elapsed = elapsedSeconds(task.id);
      const budget = task.estimated_minutes * 60;
      if (elapsed >= budget) {
        signals.push({
          id: reminderId(todayKey, task.id, "overrun"),
          kind: "overrun",
          taskId: task.id,
          dateKey: todayKey,
          taskTitle: task.title,
          title: "Over your estimate",
          body: `${formatDurationCompact(elapsed)} spent against a ${task.estimated_minutes} min estimate.`,
          dueAt: nowMs - (elapsed - budget) * 1000
        });
      }
    }
  }

  return signals.sort((a, b) => a.dueAt - b.dueAt);
}
