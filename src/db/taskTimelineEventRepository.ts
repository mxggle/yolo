import { getDatabase } from "./client";
import type { TaskTimelineEvent, TaskTimelineEventType, TaskTimelineEventWithTask } from "../types";
import { endOfDateKey, startOfDateKey } from "../utils/date";
import { createId } from "../utils/id";

const TASK_TIMELINE_EVENT_SELECT = `SELECT * FROM task_timeline_events`;

export const taskTimelineEventRepository = {
  async record(
    taskId: string,
    eventType: TaskTimelineEventType,
    occurredAt = new Date().toISOString()
  ): Promise<TaskTimelineEvent> {
    const db = await getDatabase();
    const event: TaskTimelineEvent = {
      id: createId("task_event"),
      task_id: taskId,
      event_type: eventType,
      occurred_at: occurredAt,
      created_at: occurredAt
    };

    await db.execute(
      `INSERT INTO task_timeline_events (id, task_id, event_type, occurred_at, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [event.id, event.task_id, event.event_type, event.occurred_at, event.created_at]
    );

    return event;
  },

  async getEventsForDate(date: string): Promise<TaskTimelineEventWithTask[]> {
    const db = await getDatabase();
    return db.select<TaskTimelineEventWithTask[]>(
      `SELECT
        task_timeline_events.*,
        tasks.title AS task_title,
        tasks.category_id AS category_id,
        categories.name AS category_name,
        categories.color AS category_color
       FROM task_timeline_events
       INNER JOIN tasks ON tasks.id = task_timeline_events.task_id
       LEFT JOIN categories ON categories.id = tasks.category_id
       WHERE task_timeline_events.occurred_at >= $1
         AND task_timeline_events.occurred_at < $2
       ORDER BY task_timeline_events.occurred_at ASC, task_timeline_events.created_at ASC`,
      [startOfDateKey(date).toISOString(), endOfDateKey(date).toISOString()]
    );
  },

  async getEventsForTask(taskId: string): Promise<TaskTimelineEvent[]> {
    const db = await getDatabase();
    return db.select<TaskTimelineEvent[]>(
      `${TASK_TIMELINE_EVENT_SELECT} WHERE task_id = $1 ORDER BY occurred_at ASC, created_at ASC`,
      [taskId]
    );
  }
};
