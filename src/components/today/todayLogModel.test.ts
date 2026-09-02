import { describe, expect, it } from "vitest";
import type { TaskTimelineEventWithTask, TimeEntryWithTask } from "../../types";
import { buildTodayLogTimeline, gapBefore, getTrailingGap } from "./todayLogModel";

const category = {
  task_title: "Coding",
  task_estimated_minutes: null,
  category_id: "development",
  category_name: "Development",
  category_color: "#7c3aed"
};

function event(
  id: string,
  event_type: TaskTimelineEventWithTask["event_type"],
  occurred_at: string
): TaskTimelineEventWithTask {
  return {
    id,
    task_id: "task-1",
    event_type,
    occurred_at,
    created_at: occurred_at,
    ...category
  };
}

const entry: TimeEntryWithTask = {
  id: "entry-1",
  task_id: "task-1",
  start_at: "2026-07-10T07:52:00.000Z",
  end_at: "2026-07-10T07:54:00.000Z",
  duration_seconds: 120,
  note: null,
  blocker: null,
  next_action: null,
  completion_rate: null,
  created_at: "2026-07-10T07:52:00.000Z",
  updated_at: "2026-07-10T07:54:00.000Z",
  ...category
};

const resumedEntry: TimeEntryWithTask = {
  ...entry,
  id: "entry-2",
  start_at: "2026-07-10T08:54:00.000Z",
  end_at: "2026-07-10T08:56:00.000Z",
  created_at: "2026-07-10T08:54:00.000Z",
  updated_at: "2026-07-10T08:56:00.000Z"
};

describe("today log timeline", () => {
  it("keeps the full start, pause, and completion sequence", () => {
    const timeline = buildTodayLogTimeline(
      [entry],
      [],
      [
        event("started", "started", "2026-07-10T07:52:00.000Z"),
        event("paused", "paused", "2026-07-10T07:54:00.000Z"),
        event("completed", "completed", "2026-07-10T08:54:00.000Z")
      ],
      new Date("2026-07-10T09:00:00.000Z")
    );

    expect(timeline.map((item) => item.kind === "event" ? item.event.event_type : item.kind)).toEqual([
      "started",
      "entry",
      "paused",
      "completed"
    ]);
    expect(gapBefore(timeline, 3)).toEqual({ seconds: 60 * 60, kind: "paused" });
  });

  it("keeps an open pause visible through the current time", () => {
    const timeline = buildTodayLogTimeline(
      [entry],
      [],
      [
        event("started", "started", "2026-07-10T07:52:00.000Z"),
        event("paused", "paused", "2026-07-10T07:54:00.000Z")
      ],
      new Date("2026-07-10T08:54:00.000Z")
    );

    expect(getTrailingGap(timeline, new Date("2026-07-10T08:54:00.000Z"))).toEqual({
      seconds: 60 * 60,
      kind: "paused"
    });
  });

  it("keeps a resume as a distinct event and work interval", () => {
    const timeline = buildTodayLogTimeline(
      [entry, resumedEntry],
      [],
      [
        event("started", "started", "2026-07-10T07:52:00.000Z"),
        event("paused", "paused", "2026-07-10T07:54:00.000Z"),
        event("resumed", "resumed", "2026-07-10T08:54:00.000Z"),
        event("completed", "completed", "2026-07-10T08:56:00.000Z")
      ],
      new Date("2026-07-10T09:00:00.000Z")
    );

    expect(timeline.map((item) => item.kind === "event" ? item.event.event_type : item.kind)).toEqual([
      "started",
      "entry",
      "paused",
      "resumed",
      "entry",
      "completed"
    ]);
    expect(gapBefore(timeline, 3)).toEqual({ seconds: 60 * 60, kind: "paused" });
  });
});
