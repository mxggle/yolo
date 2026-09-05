import type { CalendarEventWithCalendar, Category, Task } from "../../../types";
import { committedMinutes, eventsOnDay, formatClock } from "../../calendar/agenda";
import type { AssistantContext, ContextCalendar, ContextTask } from "./types";
import type { RetrospectiveInsights } from "../../retrospect/types";
import type { MemoryEntry } from "./memory/types";
import type { AssistantSkill } from "./skills/types";
import { computeDayBriefing } from "./dayBriefing";
import type { PermissionLevel } from "./agentTools/types";

const BACKLOG_CAP = 30;

/** Just the fields the builder reads from taskStore — keeps it test-friendly. */
export type AssistantStoreSnapshot = {
  selectedDate: string;
  tasks: Task[];
  backlogTasks: Task[];
  categories: Category[];
  allTasks: Task[];
  profile?: string;
  targetMinutes?: number;
  assistantName?: string;
  assistantSoul?: string;
  learnedMemories?: MemoryEntry[];
  learnedSkills?: AssistantSkill[];
  permissionLevel?: PermissionLevel;
  /** Events mirrored from connected calendars, already filtered for display. */
  calendarEvents?: CalendarEventWithCalendar[];
};

function toContextTask(task: Task, selectedDate: string): ContextTask {
  return {
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    estimatedMinutes: task.estimated_minutes,
    categoryId: task.category_id,
    dueDate: task.due_date,
    isOverdue: Boolean(task.due_date && task.due_date < selectedDate),
    plannedStartTime: task.planned_start_time,
    plannedEndTime: task.planned_end_time
  };
}

/**
 * The day's meetings, as context the assistant can plan *around*.
 *
 * Deliberately read-only and deliberately capped. The assistant proposes
 * changes to tasks, never to the calendar — Yolo does not write there — so
 * these exist to stop it from cheerfully filling an afternoon that is already
 * three meetings deep. A day with forty events is a day whose shape is obvious
 * from the total alone, so the list stops and the number carries the rest.
 */
const CALENDAR_EVENT_CAP = 20;

function toContextCalendar(
  events: CalendarEventWithCalendar[],
  selectedDate: string
): ContextCalendar | null {
  const onDay = eventsOnDay(events, selectedDate).filter(
    (event) => event.status !== "cancelled" && event.self_response !== "declined"
  );
  if (onDay.length === 0) return null;

  return {
    events: onDay.slice(0, CALENDAR_EVENT_CAP).map((event) => ({
      title: event.title,
      start: formatClock(new Date(event.start_at)),
      end: formatClock(new Date(event.end_at)),
      allDay: event.all_day,
      calendar: event.calendar_summary,
      ...(event.attendee_count > 1 ? { attendees: event.attendee_count } : {}),
      ...(event.self_response && event.self_response !== "accepted"
        ? { response: event.self_response }
        : {})
    })),
    committedMinutes: committedMinutes(onDay, selectedDate)
  };
}

export function buildAssistantContext(
  snapshot: AssistantStoreSnapshot,
  insights?: RetrospectiveInsights | null
): AssistantContext {
  const tasks = snapshot.tasks.map((task) => toContextTask(task, snapshot.selectedDate));
  const calendar = toContextCalendar(snapshot.calendarEvents ?? [], snapshot.selectedDate);
  return {
    // The day the user is currently viewing (selectedDate), which the assistant treats as "today".
    today: snapshot.selectedDate,
    categories: snapshot.categories.map((category) => ({ id: category.id, name: category.name })),
    tasks,
    backlog: snapshot.backlogTasks.slice(0, BACKLOG_CAP).map((task) => toContextTask(task, snapshot.selectedDate)),
    allTasksCount: snapshot.allTasks.length,
    assistantName: snapshot.assistantName ?? "",
    assistantSoul: snapshot.assistantSoul ?? "",
    allTaskRefs: snapshot.allTasks.map((task) => ({ id: task.id, title: task.title })),
    briefing: computeDayBriefing(tasks, snapshot.backlogTasks.length, snapshot.targetMinutes ?? 0),
    ...(snapshot.profile && snapshot.profile.trim().length > 0
      ? { profile: snapshot.profile.trim() }
      : {}),
    ...(insights && insights.hasData ? { retro: insights } : {}),
    ...(snapshot.learnedMemories && snapshot.learnedMemories.length > 0
      ? { learnedMemories: snapshot.learnedMemories }
      : {}),
    ...(snapshot.learnedSkills && snapshot.learnedSkills.length > 0
      ? { learnedSkills: snapshot.learnedSkills }
      : {}),
    ...(snapshot.permissionLevel ? { permissionLevel: snapshot.permissionLevel } : {}),
    ...(calendar ? { calendar } : {})
  };
}
