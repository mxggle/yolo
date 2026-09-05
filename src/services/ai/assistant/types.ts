import type { TaskPriority, TaskStatus } from "../../../types";
import type { ChatRole } from "../providers";
import type { RetrospectiveInsights } from "../../retrospect/types";
import type { DayBriefing } from "./dayBriefing";
import type { PermissionLevel, ToolCallRecord } from "./agentTools/types";
import type { MemoryEntry } from "./memory/types";
import type { AssistantSkill } from "./skills/types";

export type { ChatRole };

/** Compact task shape handed to the model. Intentionally camelCase (mapped from
 *  the snake_case Task model) — keep in sync with the context builder. */
export type ContextTask = {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority;
  estimatedMinutes: number | null;
  categoryId: string | null;
  dueDate?: string | null;
  isOverdue?: boolean;
  plannedStartTime: string | null;
  plannedEndTime: string | null;
};

/**
 * One mirrored calendar event, flattened for the model. Times are local `HH:mm`
 * because that is the vocabulary the rest of the prompt (and the task tools)
 * already speak.
 */
export type ContextCalendarEvent = {
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  calendar: string;
  attendees?: number;
  /** Present only when it is not a plain "going". */
  response?: "declined" | "tentative" | "needsAction";
};

/**
 * The day's commitments, as read-only context.
 *
 * `committedMinutes` is computed in TypeScript with overlaps merged — the model
 * narrates it, never derives it.
 */
export type ContextCalendar = {
  events: ContextCalendarEvent[];
  committedMinutes: number;
};

export type AssistantContext = {
  today: string; // date key YYYY-MM-DD
  currentTime?: string; // local timestamp captured at the start of the assistant turn
  categories: { id: string; name: string }[];
  tasks: ContextTask[]; // tasks visible in the selected day's pane, including overdue carry-over
  backlog: ContextTask[]; // capped slice of backlog
  allTasksCount?: number; // total tasks searchable via search_tasks
  assistantName: string; // the assistant's configured name
  assistantSoul: string; // raw SOUL markdown ("" → default soul applied downstream)
  allTaskRefs: { id: string; title: string }[]; // id+title for EVERY task, for id validation
  profile?: string; // the user's own "About me" description, when set
  briefing?: DayBriefing; // deterministic snapshot of today's load
  retro?: RetrospectiveInsights; // present only when there is history to report
  learnedMemories?: MemoryEntry[]; // ranked top-K for this turn (empty/absent → no block)
  learnedSkills?: AssistantSkill[]; // ranked top-K reusable skills for this turn (empty/absent → no block)
  permissionLevel?: PermissionLevel;
  calendar?: ContextCalendar; // connected-calendar commitments for `today`; absent when nothing is connected
};

export type ChatMessage = {
  id: string;
  role: ChatRole;
  content: string; // user text (as displayed), or assistant reply (markdown)
  modelContent?: string; // what to send to the model when it differs from `content` (e.g. Plan-mode wrapping); transient, not persisted
  createdAt: string; // ISO
  toolCalls?: ToolCallRecord[];
  stopped?: boolean; // true when a stream was aborted by the user (transient; not persisted)
};
