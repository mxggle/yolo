import type { RestSession, TaskTimelineEventWithTask, TimeEntryWithTask } from "../../types";

const MIN_GAP_SECONDS = 60;

export type TimelineItem =
  | { kind: "entry"; id: string; start: Date; end: Date; ongoing: boolean; entry: TimeEntryWithTask }
  | { kind: "rest"; id: string; start: Date; end: Date; ongoing: boolean; session: RestSession }
  | { kind: "event"; id: string; start: Date; end: Date; event: TaskTimelineEventWithTask };

export type TimelineGap = {
  seconds: number;
  kind: "paused" | "untracked";
};

function tieBreakOrder(item: TimelineItem): number {
  if (item.kind !== "event") return 1;
  return item.event.event_type === "started" || item.event.event_type === "resumed" ? 0 : 2;
}

/**
 * Merge persisted work, rest, and lifecycle facts into the order the day
 * actually happened. Start/resume events intentionally sit before their work
 * interval; pause/done events sit after the interval they close.
 */
export function buildTodayLogTimeline(
  entries: TimeEntryWithTask[],
  restSessions: RestSession[],
  events: TaskTimelineEventWithTask[],
  now: Date
): TimelineItem[] {
  return [
    ...entries.map<TimelineItem>((entry) => ({
      kind: "entry",
      id: entry.id,
      start: new Date(entry.start_at),
      end: entry.end_at ? new Date(entry.end_at) : now,
      ongoing: !entry.end_at,
      entry
    })),
    ...restSessions.map<TimelineItem>((session) => ({
      kind: "rest",
      id: session.id,
      start: new Date(session.start_at),
      end: session.end_at ? new Date(session.end_at) : now,
      ongoing: !session.end_at,
      session
    })),
    ...events.map<TimelineItem>((event) => ({
      kind: "event",
      id: event.id,
      start: new Date(event.occurred_at),
      end: new Date(event.occurred_at),
      event
    }))
  ].sort((a, b) => {
    const byTime = a.start.getTime() - b.start.getTime();
    if (byTime !== 0) return byTime;
    const byPlacement = tieBreakOrder(a) - tieBreakOrder(b);
    if (byPlacement !== 0) return byPlacement;
    return a.id.localeCompare(b.id);
  });
}

/** Untracked time between two recorded timeline facts. */
export function gapBefore(timeline: TimelineItem[], index: number): TimelineGap | null {
  if (index === 0) return null;
  const previous = timeline[index - 1];
  const seconds = (timeline[index].start.getTime() - previous.end.getTime()) / 1000;
  if (seconds < MIN_GAP_SECONDS) return null;

  return {
    seconds,
    kind: previous.kind === "event" && previous.event.event_type === "paused" ? "paused" : "untracked"
  };
}

/** A current pause has no later event yet, so render it through the live now. */
export function getTrailingGap(timeline: TimelineItem[], now: Date): TimelineGap | null {
  const last = timeline[timeline.length - 1];
  if (last?.kind !== "event" || last.event.event_type !== "paused") return null;

  const seconds = (now.getTime() - last.start.getTime()) / 1000;
  return seconds >= MIN_GAP_SECONDS ? { seconds, kind: "paused" } : null;
}
