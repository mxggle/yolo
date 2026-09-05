import { useCallback } from "react";
import { taskDraftFromEvent } from "../../services/calendar/agenda";
import { useSettingsStore } from "../../stores/settingsStore";
import { useTaskStore } from "../../stores/taskStore";
import { useUiStore } from "../../stores/uiStore";
import type { CalendarEventWithCalendar, Task } from "../../types";
import { toDateKey } from "../../utils/date";
import { openExternal } from "../../utils/openExternal";

/**
 * The three things you can do with a mirrored event.
 *
 * Two of them just leave: joining the call, and opening the event in Google
 * Calendar — which is where an event is actually *edited*. Yolo never pretends
 * to own that.
 *
 * The third is the one that matters. `focusOnEvent` turns a meeting into a task
 * and starts the clock on it, because that is the whole reason the calendar is
 * here: a meeting is an hour of your day, and Yolo's promise is an honest
 * record of where the hours went. Until an event becomes a task, it is time
 * nobody is counting.
 *
 * The task is a copy, not a link. The meeting can move afterwards; Yolo's
 * record of what you actually did stays true.
 */
export function useEventActions() {
  const createTask = useTaskStore((state) => state.createTask);
  const startTask = useTaskStore((state) => state.startTask);
  const defaultCategoryId = useSettingsStore((state) => state.settings.defaultCategoryId);

  const joinMeeting = useCallback((event: CalendarEventWithCalendar) => {
    if (event.meeting_url) void openExternal(event.meeting_url);
  }, []);

  const openInProvider = useCallback((event: CalendarEventWithCalendar) => {
    if (event.html_link) void openExternal(event.html_link);
  }, []);

  const focusOnEvent = useCallback(
    async (event: CalendarEventWithCalendar) => {
      const dateKey = toDateKey(new Date(event.start_at));
      const draft = taskDraftFromEvent(event, dateKey, { categoryId: defaultCategoryId });

      // Clicking "Focus" twice on the same meeting should resume it, not file a
      // duplicate. Title plus slot is enough to identify it: those are exactly
      // the fields the draft is built from.
      const matches = (task: Task) =>
        task.title === draft.title &&
        task.due_date === dateKey &&
        task.planned_start_time === (draft.planned_start_time ?? null) &&
        task.status !== "dropped";

      let task = useTaskStore.getState().tasks.find(matches);
      if (!task) {
        const created = await createTask(draft);
        // `createTask` refreshes the store and reports its own failure.
        if (!created.ok) return;
        task = useTaskStore.getState().tasks.find(matches);
      }

      if (!task) {
        useUiStore.getState().addToast({
          kind: "error",
          title: "Could not open a focus session for this event"
        });
        return;
      }

      const outcome = await startTask(task.id);
      if (outcome === "started") {
        useUiStore.getState().highlightTask(task.id);
      }
    },
    [createTask, startTask, defaultCategoryId]
  );

  return { joinMeeting, openInProvider, focusOnEvent };
}
