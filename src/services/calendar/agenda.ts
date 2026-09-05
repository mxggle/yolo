import type { CalendarEventWithCalendar, CreateTaskInput, Task } from "../../types";
import { endOfDateKey, startOfDateKey } from "../../utils/date";

/**
 * Turning the mirrored calendar into the shapes the UI draws.
 *
 * All of it is pure and clock-injected, which is what lets the interesting
 * cases — an event straddling midnight, three meetings on top of each other,
 * "starts in 4 minutes" — be tested rather than eyeballed.
 *
 * The organising idea is that a day has three bands, and they are genuinely
 * different kinds of thing rather than one list with flags:
 *
 * - **All-day** events are context ("Berlin", "Anna off"). They frame the day.
 * - **Timed** items are the day's spine: meetings you owe someone else, and
 *   tasks you gave a time to. Merged and sorted together, because that is how
 *   the day actually arrives.
 * - **Untimed** tasks are the work you can place anywhere. They stay a separate
 *   band so a full calendar never buries them.
 */

const MINUTES_PER_DAY = 1440;

// ── Filtering ─────────────────────────────────────────────────────────────────

export type EventFilters = {
  /** Include events the user declined. */
  showDeclined: boolean;
  /** Include all-day events. */
  showAllDay: boolean;
};

/**
 * Applies the user's display preferences.
 *
 * A declined meeting is hidden by default because it is not a claim on your
 * time — the whole point of declining it was to get the hour back, and leaving
 * it on the timeline makes the day read as busier than it is.
 */
export function filterEvents(
  events: CalendarEventWithCalendar[],
  filters: EventFilters
): CalendarEventWithCalendar[] {
  return events.filter((event) => {
    if (event.status === "cancelled") return false;
    if (!filters.showDeclined && event.self_response === "declined") return false;
    if (!filters.showAllDay && event.all_day) return false;
    return true;
  });
}

/** Events overlapping the given local day. */
export function eventsOnDay(
  events: CalendarEventWithCalendar[],
  dateKey: string
): CalendarEventWithCalendar[] {
  const dayStart = startOfDateKey(dateKey).getTime();
  const dayEnd = endOfDateKey(dateKey).getTime();
  return events.filter((event) => {
    const start = new Date(event.start_at).getTime();
    const end = new Date(event.end_at).getTime();
    if (Number.isNaN(start) || Number.isNaN(end)) return false;
    return end > dayStart && start < dayEnd;
  });
}

// ── The merged day ────────────────────────────────────────────────────────────

export type AgendaEventItem = {
  kind: "event";
  id: string;
  /** Minutes from local midnight; clamped for events that began yesterday. */
  startMinutes: number;
  endMinutes: number;
  event: CalendarEventWithCalendar;
};

export type AgendaTaskItem = {
  kind: "task";
  id: string;
  startMinutes: number;
  task: Task;
};

export type AgendaItem = AgendaEventItem | AgendaTaskItem;

export type DayAgenda = {
  /** All-day and multi-day events, drawn as banners above the day. */
  allDay: CalendarEventWithCalendar[];
  /** Meetings and time-boxed tasks, in the order the day delivers them. */
  timed: AgendaItem[];
  /** Tasks with no planned time — the day's flexible work. */
  untimed: Task[];
};

/**
 * Merges a day's events and tasks into the three bands above.
 *
 * Events and time-boxed tasks are interleaved rather than stacked in separate
 * sections: at 10:00 it does not matter to you whether the next thing is a
 * meeting or a task you scheduled — what matters is that it is next. When both
 * start at the same minute the event sorts first, because it is the one with
 * someone else waiting on it.
 */
export function buildDayAgenda(
  events: CalendarEventWithCalendar[],
  tasks: Task[],
  dateKey: string
): DayAgenda {
  const dayStart = startOfDateKey(dateKey).getTime();
  const dayEnd = endOfDateKey(dateKey).getTime();

  const allDay: CalendarEventWithCalendar[] = [];
  const timed: AgendaItem[] = [];

  for (const event of eventsOnDay(events, dateKey)) {
    if (event.all_day) {
      allDay.push(event);
      continue;
    }
    timed.push({
      kind: "event",
      id: event.id,
      startMinutes: clampToDay(new Date(event.start_at).getTime(), dayStart, dayEnd),
      endMinutes: clampToDay(new Date(event.end_at).getTime(), dayStart, dayEnd),
      event
    });
  }

  const untimed: Task[] = [];
  for (const task of tasks) {
    const startMinutes = parseClockMinutes(task.planned_start_time);
    if (startMinutes === null) {
      untimed.push(task);
      continue;
    }
    timed.push({ kind: "task", id: task.id, startMinutes, task });
  }

  timed.sort((a, b) => {
    if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
    if (a.kind !== b.kind) return a.kind === "event" ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  return { allDay, timed, untimed };
}

/** `HH:mm` → minutes from midnight, or null when unset or malformed. */
export function parseClockMinutes(value: string | null): number | null {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function clampToDay(instant: number, dayStart: number, dayEnd: number): number {
  if (Number.isNaN(instant)) return 0;
  const clamped = Math.min(Math.max(instant, dayStart), dayEnd);
  return Math.round((clamped - dayStart) / 60_000);
}

// ── What's next ───────────────────────────────────────────────────────────────

export type UpNext = {
  event: CalendarEventWithCalendar;
  /** True while the event is happening. */
  live: boolean;
  /** Minutes until it starts; 0 once it has. */
  minutesUntil: number;
  /** Minutes until it ends, when live. */
  minutesRemaining: number;
};

/**
 * The one event worth a line at the top of the day: the meeting happening now,
 * or the next one to start.
 *
 * All-day events are skipped — "Berlin" is not something you are about to be
 * late for, and treating it as the next event would permanently pin a banner
 * that never counts down. `withinMinutes` keeps the strip quiet on a day whose
 * next meeting is seven hours away.
 */
export function findUpNext(
  events: CalendarEventWithCalendar[],
  now: Date,
  withinMinutes = 8 * 60
): UpNext | null {
  const nowMs = now.getTime();
  const horizon = nowMs + withinMinutes * 60_000;

  let best: UpNext | null = null;
  for (const event of events) {
    if (event.all_day) continue;
    const start = new Date(event.start_at).getTime();
    const end = new Date(event.end_at).getTime();
    if (Number.isNaN(start) || Number.isNaN(end)) continue;
    if (end <= nowMs) continue;
    if (start > horizon) continue;

    const live = start <= nowMs;
    const candidate: UpNext = {
      event,
      live,
      minutesUntil: live ? 0 : Math.max(0, Math.round((start - nowMs) / 60_000)),
      minutesRemaining: Math.max(0, Math.round((end - nowMs) / 60_000))
    };

    // A meeting already running beats one that hasn't started; otherwise the
    // earlier start wins.
    if (!best) {
      best = candidate;
      continue;
    }
    if (candidate.live && !best.live) {
      best = candidate;
      continue;
    }
    if (candidate.live === best.live && start < new Date(best.event.start_at).getTime()) {
      best = candidate;
    }
  }

  return best;
}

/**
 * How many minutes of a day are already spoken for by timed events.
 *
 * Overlapping meetings are merged rather than summed: double-booking two hours
 * against each other costs you two hours, not four, and an assistant told
 * otherwise would plan a day that does not exist. All-day events contribute
 * nothing — they mark a day rather than consume hours in it.
 */
export function committedMinutes(
  events: CalendarEventWithCalendar[],
  dateKey: string
): number {
  const dayStart = startOfDateKey(dateKey).getTime();
  const dayEnd = endOfDateKey(dateKey).getTime();

  const spans = events
    .filter((event) => !event.all_day)
    .map((event) => ({
      start: clampToDay(new Date(event.start_at).getTime(), dayStart, dayEnd),
      end: clampToDay(new Date(event.end_at).getTime(), dayStart, dayEnd)
    }))
    .filter((span) => span.end > span.start)
    .sort((a, b) => a.start - b.start);

  let total = 0;
  let openStart: number | null = null;
  let openEnd = 0;

  for (const span of spans) {
    if (openStart === null) {
      openStart = span.start;
      openEnd = span.end;
      continue;
    }
    if (span.start <= openEnd) {
      openEnd = Math.max(openEnd, span.end);
      continue;
    }
    total += openEnd - openStart;
    openStart = span.start;
    openEnd = span.end;
  }
  if (openStart !== null) total += openEnd - openStart;

  return total;
}

// ── Column layout for the day / week grid ────────────────────────────────────

export type PositionedEvent = {
  event: CalendarEventWithCalendar;
  /** Offset from the top of the day, 0–100. */
  topPct: number;
  /** Height as a share of the day, > 0. */
  heightPct: number;
  /** Which of `lanes` side-by-side columns this event occupies. */
  lane: number;
  /** How many columns the overlapping cluster needs. */
  lanes: number;
};

/** Below this, a block is a sliver you cannot read or click. */
const MIN_HEIGHT_PCT = (15 / MINUTES_PER_DAY) * 100;

/**
 * Positions one day's timed events, splitting overlapping ones into columns.
 *
 * The lane assignment is the classic two-pass sweep: walk events in start
 * order, close off a cluster whenever nothing is still running, and give every
 * event in a cluster the first free column. Sizing a cluster by its own width
 * (rather than the day's busiest moment) is what keeps a quiet afternoon
 * full-width next to a triple-booked morning.
 */
export function layoutDay(
  events: CalendarEventWithCalendar[],
  dateKey: string
): PositionedEvent[] {
  const dayStart = startOfDateKey(dateKey).getTime();
  const dayEnd = endOfDateKey(dateKey).getTime();

  const spans = events
    .filter((event) => !event.all_day)
    .map((event) => ({
      event,
      start: clampToDay(new Date(event.start_at).getTime(), dayStart, dayEnd),
      end: clampToDay(new Date(event.end_at).getTime(), dayStart, dayEnd)
    }))
    .filter((span) => Number.isFinite(span.start) && Number.isFinite(span.end))
    .sort((a, b) => a.start - b.start || b.end - a.end || a.event.id.localeCompare(b.event.id));

  const positioned: PositionedEvent[] = [];
  let cluster: Array<{ span: (typeof spans)[number]; lane: number }> = [];
  let clusterLanes = 0;
  let clusterEnd = -1;

  function flush() {
    for (const member of cluster) {
      const height = Math.max(member.span.end - member.span.start, 0);
      positioned.push({
        event: member.span.event,
        topPct: (member.span.start / MINUTES_PER_DAY) * 100,
        heightPct: Math.max((height / MINUTES_PER_DAY) * 100, MIN_HEIGHT_PCT),
        lane: member.lane,
        lanes: clusterLanes
      });
    }
    cluster = [];
    clusterLanes = 0;
    clusterEnd = -1;
  }

  for (const span of spans) {
    // Nothing from the previous cluster is still running: it is finished.
    if (cluster.length > 0 && span.start >= clusterEnd) flush();

    // First column not occupied by something this event overlaps.
    const taken = new Set(
      cluster.filter((member) => member.span.end > span.start).map((member) => member.lane)
    );
    let lane = 0;
    while (taken.has(lane)) lane += 1;

    cluster.push({ span, lane });
    clusterLanes = Math.max(clusterLanes, lane + 1);
    clusterEnd = Math.max(clusterEnd, span.end);
  }
  flush();

  return positioned;
}

/** A planned task placed on the same 24-hour axis as the events. */
export type PositionedTask = {
  task: Task;
  topPct: number;
  heightPct: number;
};

/**
 * Positions the day's time-boxed tasks.
 *
 * They get their own rail rather than sharing the events' lanes, because the
 * two are answers to different questions: the events are what the day *owes*,
 * the tasks are what you *intend*. Overlaying them would suggest a conflict
 * where there is only a plan; setting them side by side is what makes an
 * over-committed morning visible at a glance.
 *
 * A task with a start but no end is given a nominal block from its estimate, or
 * half an hour when it has neither — enough to see, not enough to claim.
 */
export function layoutPlannedTasks(tasks: Task[], dateKey: string): PositionedTask[] {
  const positioned: PositionedTask[] = [];

  for (const task of tasks) {
    if (task.due_date !== dateKey) continue;
    const start = parseClockMinutes(task.planned_start_time);
    if (start === null) continue;

    const end = parseClockMinutes(task.planned_end_time);
    const length =
      end !== null && end > start ? end - start : Math.max(task.estimated_minutes ?? 30, 15);
    const clampedEnd = Math.min(start + length, MINUTES_PER_DAY);

    positioned.push({
      task,
      topPct: (start / MINUTES_PER_DAY) * 100,
      heightPct: Math.max(((clampedEnd - start) / MINUTES_PER_DAY) * 100, MIN_HEIGHT_PCT)
    });
  }

  return positioned.sort((a, b) => a.topPct - b.topPct);
}

// ── Turning an event into work ────────────────────────────────────────────────

/**
 * The task Yolo would create for an event, so "focus on this meeting" produces
 * a real record you own — with the meeting's title, its slot, and its length as
 * the estimate.
 *
 * This is the only direction data flows between the two: the calendar is
 * mirrored, and the task is Yolo's. Editing the task later never writes back.
 */
export function taskDraftFromEvent(
  event: CalendarEventWithCalendar,
  dateKey: string,
  defaults: { categoryId?: string | null } = {}
): CreateTaskInput {
  const start = new Date(event.start_at);
  const end = new Date(event.end_at);
  const minutes = Math.max(1, Math.round((end.getTime() - start.getTime()) / 60_000));

  return {
    title: event.title,
    description: event.location ?? event.meeting_url ?? null,
    category_id: defaults.categoryId ?? null,
    due_date: dateKey,
    estimated_minutes: event.all_day ? null : minutes,
    ...(event.all_day
      ? {}
      : {
          planned_start_time: formatClock(start),
          planned_end_time: formatClock(end),
          sort_order: start.getHours() * 60 + start.getMinutes()
        })
  };
}

/** A local `HH:mm` label, the format tasks store planned times in. */
export function formatClock(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** `09:30 – 10:15`, or `All day`, for an event's time label. */
export function formatEventRange(event: CalendarEventWithCalendar): string {
  if (event.all_day) return "All day";
  return `${formatClock(new Date(event.start_at))} – ${formatClock(new Date(event.end_at))}`;
}
