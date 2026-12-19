/**
 * The actions a reminder offers, defined once and rendered by every surface —
 * the inbox row, the alert card, and the full-screen takeover. Keeping them
 * here is what makes "answer it from wherever you saw it" true: the buttons on
 * a full-screen alert are the same buttons as the ones in the inbox, because
 * they are literally the same objects.
 *
 * Answering a reminder always resolves it. Snoozing holds it. Nothing here
 * leaves a reminder sitting in the inbox in a state the user thinks they dealt
 * with.
 */
import { addDays, addMinutes } from "date-fns";
import { useReminderStore } from "../../stores/reminderStore";
import { useTaskStore } from "../../stores/taskStore";
import type { Task } from "../../types";
import { toDateKey } from "../../utils/date";
import { taskDateTime } from "./rules";
import type { Reminder } from "./types";

export type ReminderActionVariant = "primary" | "secondary" | "ghost" | "danger";

export type ReminderAction = {
  /** Stable within one reminder; the full-screen window reports this back. */
  id: string;
  label: string;
  variant?: ReminderActionVariant;
  run: () => void | Promise<unknown>;
};

/** Default snooze, matching the length of a short detour. */
export const DEFAULT_SNOOZE_MINUTES = 30;

/**
 * Give a running task more room: push its planned end out from *now* (not from
 * an end time that may be well in the past, which would land in the past again)
 * and hold the reminder for the same span.
 */
async function extendPlannedEnd(task: Task, minutes: number): Promise<void> {
  const endAt = taskDateTime(task, task.planned_end_time);
  if (!endAt) {
    return;
  }
  const from = endAt.getTime() > Date.now() ? endAt : new Date();
  let next = addMinutes(from, minutes);
  // `planned_end_time` is a same-day HH:MM, so a value past midnight would be
  // read back as early *today* — i.e. already elapsed. Clamp to end of day.
  if (toDateKey(next) !== task.due_date) {
    next = new Date(endAt);
    next.setHours(23, 59, 0, 0);
  }
  const hh = String(next.getHours()).padStart(2, "0");
  const mm = String(next.getMinutes()).padStart(2, "0");
  await useTaskStore.getState().updateTask(task.id, { planned_end_time: `${hh}:${mm}` });
}

async function extendEstimate(task: Task, minutes: number): Promise<void> {
  const current = task.estimated_minutes ?? 0;
  await useTaskStore.getState().updateTask(task.id, { estimated_minutes: current + minutes });
}

/**
 * The buttons for one reminder, in priority order. The first is the one the
 * user most likely wants and is styled `primary`; surfaces with limited room
 * (the OS banner, a narrow inbox row) show a prefix of this list.
 */
export function buildReminderActions(reminder: Reminder): ReminderAction[] {
  const taskStore = useTaskStore.getState();
  const reminderStore = useReminderStore.getState();
  const task = taskStore.tasks.find((candidate) => candidate.id === reminder.taskId);
  const resolve = () => reminderStore.resolve(reminder.id);
  const snooze = (minutes: number) => reminderStore.snooze(reminder.id, minutes);

  if (!task) {
    return [{ id: "dismiss", label: "Dismiss", variant: "ghost", run: resolve }];
  }

  const isRunning = taskStore.activeEntry?.task_id === task.id;

  if (reminder.kind === "start") {
    return [
      {
        id: "start",
        label: "Start now",
        variant: "primary",
        run: async () => {
          resolve();
          await taskStore.startTask(task.id);
        }
      },
      {
        id: "snooze",
        label: `Snooze ${DEFAULT_SNOOZE_MINUTES}m`,
        variant: "secondary",
        run: () => snooze(DEFAULT_SNOOZE_MINUTES)
      },
      {
        id: "tomorrow",
        label: "Tomorrow",
        variant: "secondary",
        run: async () => {
          resolve();
          await taskStore.rescheduleTask(task.id, toDateKey(addDays(new Date(), 1)));
        }
      },
      task.template_id
        ? {
            id: "skip",
            label: "Skip today",
            variant: "ghost",
            run: async () => {
              resolve();
              await taskStore.skipPlannedTask(task.id);
            }
          }
        : {
            id: "backlog",
            label: "To backlog",
            variant: "ghost",
            run: async () => {
              resolve();
              await taskStore.moveTaskToBacklog(task.id);
            }
          }
    ];
  }

  // `planned-end` and `overrun` are the same decision — keep going, stop for
  // now, or call it done — differing only in what "keep going" extends.
  const extend = reminder.kind === "overrun" ? extendEstimate : extendPlannedEnd;

  if (!isRunning) {
    return [
      {
        id: "start",
        label: "Resume",
        variant: "primary",
        run: async () => {
          resolve();
          await taskStore.startTask(task.id);
        }
      },
      {
        id: "done",
        label: "Mark done",
        variant: "secondary",
        run: async () => {
          resolve();
          await taskStore.completeTask(task.id, "Completed from a reminder");
        }
      },
      { id: "dismiss", label: "Dismiss", variant: "ghost", run: resolve }
    ];
  }

  return [
    {
      id: "done",
      label: "Mark done",
      variant: "primary",
      run: async () => {
        resolve();
        await taskStore.completeTask(task.id, "Completed from a reminder");
      }
    },
    {
      id: "extend",
      label: "+10 min",
      variant: "secondary",
      run: async () => {
        snooze(10);
        await extend(task, 10);
      }
    },
    {
      id: "pause",
      label: "Pause",
      variant: "secondary",
      run: async () => {
        resolve();
        await taskStore.pauseActiveTask();
      }
    }
  ];
}
