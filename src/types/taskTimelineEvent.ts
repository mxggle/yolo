export type TaskTimelineEventType = "started" | "paused" | "resumed" | "completed" | "dropped";

/**
 * An immutable lifecycle fact for a task. Time entries remain the source for
 * duration calculations; these events preserve the sequence that produced
 * those intervals so the log can show what actually happened.
 */
export type TaskTimelineEvent = {
  id: string;
  task_id: string;
  event_type: TaskTimelineEventType;
  occurred_at: string;
  created_at: string;
};

export type TaskTimelineEventWithTask = TaskTimelineEvent & {
  task_title: string;
  category_id: string | null;
  category_name: string | null;
  category_color: string | null;
};
