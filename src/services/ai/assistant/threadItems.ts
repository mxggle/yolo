import type { RestSession, TaskTimelineEventType, TaskTimelineEventWithTask } from "../../../types";
import type { DayBriefing } from "./dayBriefing";
import type { ChatMessage } from "./types";

/**
 * The thread **is** the day (W5, docs/agent-first-plan.md §3).
 *
 * The conversation is not the only thing that happened today: tasks were
 * started, paused and finished, breaks were taken, the day opened with a plan
 * and (sometimes) closed with a debrief. Those facts are already recorded —
 * `task_timeline_events`, `rest_sessions`, `daily_debriefs` — so this is a
 * **merged read, not a new table**.
 *
 * Everything here is pure: sources in, ordered items out. No repository, no
 * store, no `Date.now()`. That is what makes the ordering testable, and it is
 * what lets the same merge feed both the UI (MessageList) and the prompt
 * (`renderDayAggregate` → the pinned block of `CompactedContext`).
 */

export type ThreadItem =
  | { kind: "message"; id: string; at: string; message: ChatMessage }
  | { kind: "event"; id: string; at: string; event: TaskTimelineEventWithTask }
  | {
      kind: "rest";
      id: string;
      at: string;
      /** null while the break is still running. */
      endAt: string | null;
      seconds: number | null;
      session: RestSession;
    }
  | { kind: "briefing"; id: string; at: string; date: string; briefing: DayBriefing }
  | { kind: "debrief"; id: string; at: string; date: string; content: string };

export type ThreadItemKind = ThreadItem["kind"];

export type ThreadSources = {
  messages: ChatMessage[];
  events: TaskTimelineEventWithTask[];
  restSessions: RestSession[];
  /** The day-opening line: today's shape, anchored at the start of the day. */
  briefing?: { date: string; at: string; briefing: DayBriefing } | null;
  /** Today's debrief, once one has been written. */
  debrief?: { date: string; at: string; content: string } | null;
};

/**
 * Ordering within the same instant. The day opens with its briefing, system
 * facts sit before the conversation that reacted to them, and a debrief closes
 * the day. Ties *inside* one rank keep source order (see `buildThreadItems`).
 */
const KIND_RANK: Record<ThreadItemKind, number> = {
  briefing: 0,
  event: 1,
  rest: 1,
  message: 2,
  debrief: 3
};

/**
 * An unparsable timestamp sorts to the end rather than to the epoch: pushing a
 * malformed row to the bottom leaves it visible, whereas sorting it to the top
 * would bury it above content the user has already scrolled past.
 */
function timeOf(at: string): number {
  const parsed = Date.parse(at);
  return Number.isNaN(parsed) ? Number.POSITIVE_INFINITY : parsed;
}

function restSeconds(session: RestSession): number | null {
  if (!session.end_at) return null;
  if (session.duration_seconds != null) return Math.max(0, session.duration_seconds);
  const span = (timeOf(session.end_at) - timeOf(session.start_at)) / 1000;
  return Number.isFinite(span) ? Math.max(0, Math.round(span)) : null;
}

/**
 * Merge every source into the order the day actually happened.
 *
 * Ties are broken by kind rank first (`KIND_RANK`) and then by the item's
 * position in the concatenated source order, so the result is fully
 * deterministic — it never depends on `Array.prototype.sort` stability, and two
 * events recorded in the same millisecond keep the order the repository
 * returned them in.
 */
export function buildThreadItems(sources: ThreadSources): ThreadItem[] {
  const items: ThreadItem[] = [];

  if (sources.briefing) {
    items.push({
      kind: "briefing",
      id: `briefing-${sources.briefing.date}`,
      at: sources.briefing.at,
      date: sources.briefing.date,
      briefing: sources.briefing.briefing
    });
  }

  for (const event of sources.events) {
    items.push({ kind: "event", id: `event-${event.id}`, at: event.occurred_at, event });
  }

  for (const session of sources.restSessions) {
    items.push({
      kind: "rest",
      id: `rest-${session.id}`,
      at: session.start_at,
      endAt: session.end_at,
      seconds: restSeconds(session),
      session
    });
  }

  for (const message of sources.messages) {
    items.push({ kind: "message", id: `message-${message.id}`, at: message.createdAt, message });
  }

  if (sources.debrief) {
    items.push({
      kind: "debrief",
      id: `debrief-${sources.debrief.date}`,
      at: sources.debrief.at,
      date: sources.debrief.date,
      content: sources.debrief.content
    });
  }

  return items
    .map((item, index) => ({ item, index, at: timeOf(item.at) }))
    .sort((a, b) => {
      if (a.at !== b.at) return a.at - b.at;
      const byKind = KIND_RANK[a.item.kind] - KIND_RANK[b.item.kind];
      if (byKind !== 0) return byKind;
      return a.index - b.index;
    })
    .map((entry) => entry.item);
}

// ── Deterministic aggregate for the prompt ──────────────────────────────────

export type DayAggregate = {
  started: number;
  paused: number;
  resumed: number;
  completed: number;
  dropped: number;
  restCount: number;
  restSeconds: number;
  /** Titles of tasks finished today, in the order they were finished. */
  completedTitles: string[];
  /** Titles of tasks dropped today, in the order they were dropped. */
  droppedTitles: string[];
  /** The most recent system fact of the day, already rendered as a phrase. */
  lastActivity: { at: string; text: string } | null;
};

const EVENT_VERB: Record<TaskTimelineEventType, string> = {
  started: "started",
  paused: "paused",
  resumed: "resumed",
  completed: "completed",
  dropped: "dropped"
};

const TITLE_CAP = 8;

/**
 * Count what happened today, in TypeScript.
 *
 * Core project invariant: numbers are computed deterministically here and the
 * model only narrates them. The prompt therefore never receives raw event rows
 * and is never asked to tally them.
 */
export function summarizeDay(items: ThreadItem[]): DayAggregate {
  const aggregate: DayAggregate = {
    started: 0,
    paused: 0,
    resumed: 0,
    completed: 0,
    dropped: 0,
    restCount: 0,
    restSeconds: 0,
    completedTitles: [],
    droppedTitles: [],
    lastActivity: null
  };

  for (const item of items) {
    if (item.kind === "event") {
      aggregate[item.event.event_type] += 1;
      if (item.event.event_type === "completed") aggregate.completedTitles.push(item.event.task_title);
      if (item.event.event_type === "dropped") aggregate.droppedTitles.push(item.event.task_title);
      aggregate.lastActivity = {
        at: item.at,
        text: `${EVENT_VERB[item.event.event_type]} "${item.event.task_title}"`
      };
    } else if (item.kind === "rest") {
      aggregate.restCount += 1;
      aggregate.restSeconds += item.seconds ?? 0;
      aggregate.lastActivity = {
        at: item.at,
        text: item.endAt ? "took a break" : "started a break"
      };
    }
  }

  return aggregate;
}

function minutes(seconds: number): number {
  return Math.round(seconds / 60);
}

function titleList(titles: string[]): string {
  const shown = titles.slice(0, TITLE_CAP).map((title) => `"${title}"`);
  const rest = titles.length - shown.length;
  return rest > 0 ? `${shown.join(", ")}, +${rest} more` : shown.join(", ");
}

/** Wall-clock time in the user's own timezone. Recorded timestamps are UTC, so
 *  reading the ISO string's characters would report the wrong hour. */
function clockOf(at: string): string {
  const parsed = new Date(at);
  if (Number.isNaN(parsed.getTime())) return at;
  return `${String(parsed.getHours()).padStart(2, "0")}:${String(parsed.getMinutes()).padStart(2, "0")}`;
}

/**
 * Render the aggregate as the prompt's "what happened today" block. Returns ""
 * when nothing has happened yet, so an idle day adds zero tokens.
 */
export function renderDayAggregate(aggregate: DayAggregate): string {
  const touched =
    aggregate.started + aggregate.paused + aggregate.resumed + aggregate.completed + aggregate.dropped;
  if (touched === 0 && aggregate.restCount === 0) return "";

  const lines = ["What happened today (recorded by the app — do not recalculate):"];
  const counts = [
    aggregate.started > 0 ? `${aggregate.started} started` : null,
    aggregate.resumed > 0 ? `${aggregate.resumed} resumed` : null,
    aggregate.paused > 0 ? `${aggregate.paused} paused` : null,
    aggregate.completed > 0 ? `${aggregate.completed} completed` : null,
    aggregate.dropped > 0 ? `${aggregate.dropped} dropped` : null
  ].filter((part): part is string => part !== null);
  if (counts.length > 0) lines.push(`- Task activity: ${counts.join(", ")}`);
  if (aggregate.restCount > 0) {
    lines.push(`- Breaks: ${aggregate.restCount} (${minutes(aggregate.restSeconds)}m total)`);
  }
  if (aggregate.completedTitles.length > 0) {
    lines.push(`- Finished: ${titleList(aggregate.completedTitles)}`);
  }
  if (aggregate.droppedTitles.length > 0) {
    lines.push(`- Dropped: ${titleList(aggregate.droppedTitles)}`);
  }
  if (aggregate.lastActivity) {
    lines.push(`- Last activity: ${clockOf(aggregate.lastActivity.at)} — ${aggregate.lastActivity.text}`);
  }
  return lines.join("\n");
}

// ── Grouping for presentation ───────────────────────────────────────────────

export type ThreadGroup =
  | { kind: "message"; id: string; item: Extract<ThreadItem, { kind: "message" }> }
  | { kind: "system"; id: string; items: ThreadItem[] };

/**
 * Collapse runs of consecutive system facts into one group.
 *
 * The thread has to hold two very different rhythms: messages that want air
 * around them, and system lines that read as a list. Grouping lets the stream
 * space conversation generously while a burst of "started / paused / resumed"
 * stays a tight, scannable block instead of six paragraphs of chrome.
 */
export function groupThreadItems(items: ThreadItem[]): ThreadGroup[] {
  const groups: ThreadGroup[] = [];
  for (const item of items) {
    if (item.kind === "message") {
      groups.push({ kind: "message", id: item.id, item });
      continue;
    }
    const last = groups[groups.length - 1];
    if (last && last.kind === "system") {
      last.items.push(item);
    } else {
      groups.push({ kind: "system", id: item.id, items: [item] });
    }
  }
  return groups;
}
