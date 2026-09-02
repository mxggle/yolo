import type { SqliteDatabase } from "../db/database.js";
import type { TimeEntryRow } from "../db/types.js";
import type { TaskRepository } from "../repositories/taskRepository.js";
import type { Reflection, TimeEntryRepository } from "../repositories/timeEntryRepository.js";
import { createId } from "../util/id.js";

/**
 * Focus-session business rules, mirroring the desktop app's `taskStore`:
 * one active session at a time, auto-pause on switch, immutable lifecycle
 * events, and one truthful time-entry row per start/resume. Each operation runs
 * in a transaction so an agent call can never leave the database half-switched.
 */

export interface StartResult {
  entry: TimeEntryRow;
  /** Set when another task was running and got auto-paused. */
  pausedTaskId: string | null;
  /** Kept for protocol compatibility; Yolo now records every resume separately. */
  resumedPreviousBlock: boolean;
}

export interface PauseResult {
  /** Null when nothing was running. */
  pausedTaskId: string | null;
  /** Kept for protocol compatibility; truthful short blocks are never deleted. */
  entryDiscarded: boolean;
}

export interface FinishResult {
  /** The entry that was closed (or annotated), if any. */
  entry: TimeEntryRow | null;
}

export interface SessionService {
  start(taskId: string): StartResult;
  pauseActive(): PauseResult;
  complete(taskId: string, reflection?: Reflection): FinishResult;
  drop(taskId: string, reflection?: Reflection): FinishResult;
}

interface Deps {
  db: SqliteDatabase;
  tasks: TaskRepository;
  timeEntries: TimeEntryRepository;
}

export function createSessionService({ db, tasks, timeEntries }: Deps): SessionService {
  function recordEvent(
    taskId: string,
    eventType: "started" | "paused" | "resumed" | "completed" | "dropped",
    occurredAt: string
  ): void {
    db.prepare(
      `INSERT INTO task_timeline_events (id, task_id, event_type, occurred_at, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(createId("timeline"), taskId, eventType, occurredAt, occurredAt);
  }

  function newEntry(taskId: string, nowIso: string): TimeEntryRow {
    const entry: TimeEntryRow = {
      id: createId("entry"),
      task_id: taskId,
      start_at: nowIso,
      end_at: null,
      duration_seconds: null,
      note: null,
      blocker: null,
      next_action: null,
      completion_rate: null,
      created_at: nowIso,
      updated_at: nowIso
    };
    timeEntries.insert(entry);
    return entry;
  }

  return {
    start(taskId) {
      return db.transaction(() => {
        const nowIso = new Date().toISOString();
        const active = timeEntries.getActive();
        let pausedTaskId: string | null = null;

        if (active && active.task_id !== taskId) {
          // Auto-pause whatever is currently running, then start the new task.
          timeEntries.close(active.id, nowIso);
          recordEvent(active.task_id, "paused", nowIso);
          tasks.update(active.task_id, { status: "paused" });
          pausedTaskId = active.task_id;
        }

        let entry: TimeEntryRow;
        if (active && active.task_id === taskId) {
          entry = active;
        } else {
          const target = tasks.getById(taskId);
          if (!target) throw new Error(`Task not found: ${taskId}`);
          entry = newEntry(taskId, nowIso);
          recordEvent(taskId, target.status === "paused" ? "resumed" : "started", nowIso);
        }

        tasks.update(taskId, { status: "doing" });
        return { entry, pausedTaskId, resumedPreviousBlock: false };
      })();
    },

    pauseActive() {
      return db.transaction(() => {
        const nowIso = new Date().toISOString();
        const active = timeEntries.getActive();
        if (!active) {
          return { pausedTaskId: null, entryDiscarded: false };
        }
        timeEntries.close(active.id, nowIso);
        recordEvent(active.task_id, "paused", nowIso);
        tasks.update(active.task_id, { status: "paused" });
        return { pausedTaskId: active.task_id, entryDiscarded: false };
      })();
    },

    complete(taskId, reflection = {}) {
      return db.transaction(() => {
        const nowIso = new Date().toISOString();
        const entry = finishSession(timeEntries, taskId, nowIso, {
          ...reflection,
          // Completing while the session runs implies the work got done.
          completion_rate: reflection.completion_rate ?? 100
        });
        recordEvent(taskId, "completed", nowIso);
        tasks.update(taskId, { status: "done", completed_at: nowIso, dropped_at: null });
        return { entry };
      })();
    },

    drop(taskId, reflection = {}) {
      return db.transaction(() => {
        const nowIso = new Date().toISOString();
        const entry = finishSession(timeEntries, taskId, nowIso, reflection);
        recordEvent(taskId, "dropped", nowIso);
        tasks.update(taskId, { status: "dropped", completed_at: null, dropped_at: nowIso });
        return { entry };
      })();
    }
  };
}

/**
 * Wrap up tracking for a finishing task: close its running entry with the
 * reflection, or — when it was already paused — attach the reflection to its
 * most recent block (the app's "stop a paused focus" behaviour).
 */
function finishSession(
  timeEntries: TimeEntryRepository,
  taskId: string,
  nowIso: string,
  reflection: Reflection
): TimeEntryRow | null {
  const active = timeEntries.getActive();
  if (active?.task_id === taskId) {
    return timeEntries.close(active.id, nowIso, reflection);
  }

  if (reflection.note || reflection.blocker || reflection.next_action || reflection.completion_rate != null) {
    const entries = timeEntries.listForTask(taskId);
    const latest = entries[entries.length - 1];
    if (latest) {
      return timeEntries.applyReflection(latest.id, reflection);
    }
  }
  return null;
}
