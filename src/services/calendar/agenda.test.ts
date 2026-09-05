import { describe, expect, it } from "vitest";
import type { CalendarEventWithCalendar, Task } from "../../types";
import {
  buildDayAgenda,
  committedMinutes,
  filterEvents,
  findUpNext,
  layoutDay,
  layoutPlannedTasks,
  taskDraftFromEvent
} from "./agenda";

const DAY = "2026-09-05";

/** A local-time instant on the test day, so the assertions are clock-agnostic. */
function at(hours: number, minutes = 0): string {
  return new Date(2026, 8, 5, hours, minutes, 0, 0).toISOString();
}

function event(
  overrides: Partial<CalendarEventWithCalendar> & { id: string }
): CalendarEventWithCalendar {
  return {
    calendar_row_id: "cal:primary",
    account_id: "cal",
    event_id: overrides.id,
    title: "Meeting",
    description: null,
    location: null,
    start_at: at(9),
    end_at: at(10),
    all_day: false,
    status: "confirmed",
    html_link: null,
    meeting_url: null,
    organizer: null,
    attendee_count: 2,
    self_response: "accepted",
    color: null,
    created_at: at(0),
    updated_at: at(0),
    calendar_summary: "Work",
    calendar_color: "#039be5",
    account_email: "harry@example.com",
    ...overrides
  };
}

function task(overrides: Partial<Task> & { id: string }): Task {
  return {
    title: "Write the brief",
    description: null,
    category_id: null,
    status: "todo",
    priority: "medium",
    estimated_minutes: null,
    due_date: DAY,
    template_id: null,
    planned_start_time: null,
    planned_end_time: null,
    sort_order: null,
    created_at: at(0),
    updated_at: at(0),
    completed_at: null,
    dropped_at: null,
    ...overrides
  };
}

describe("filterEvents", () => {
  it("hides declined and cancelled events by default", () => {
    const kept = filterEvents(
      [
        event({ id: "a" }),
        event({ id: "b", self_response: "declined" }),
        event({ id: "c", status: "cancelled" })
      ],
      { showDeclined: false, showAllDay: true }
    );

    expect(kept.map((entry) => entry.id)).toEqual(["a"]);
  });

  it("keeps declined events when asked, but never cancelled ones", () => {
    const kept = filterEvents(
      [event({ id: "b", self_response: "declined" }), event({ id: "c", status: "cancelled" })],
      { showDeclined: true, showAllDay: true }
    );

    expect(kept.map((entry) => entry.id)).toEqual(["b"]);
  });
});

describe("buildDayAgenda", () => {
  it("interleaves meetings and time-boxed tasks in the order the day arrives", () => {
    const agenda = buildDayAgenda(
      [
        event({ id: "standup", start_at: at(9, 30), end_at: at(9, 45) }),
        event({ id: "review", start_at: at(14), end_at: at(15) })
      ],
      [
        task({ id: "deep-work", planned_start_time: "10:00", planned_end_time: "12:00" }),
        task({ id: "errand" })
      ],
      DAY
    );

    expect(agenda.timed.map((item) => item.id)).toEqual(["standup", "deep-work", "review"]);
    expect(agenda.untimed.map((entry) => entry.id)).toEqual(["errand"]);
  });

  it("puts the event first when a meeting and a task start at the same minute", () => {
    const agenda = buildDayAgenda(
      [event({ id: "sync", start_at: at(10), end_at: at(10, 30) })],
      [task({ id: "writing", planned_start_time: "10:00" })],
      DAY
    );

    expect(agenda.timed.map((item) => item.kind)).toEqual(["event", "task"]);
  });

  it("separates all-day events from the timeline", () => {
    const agenda = buildDayAgenda(
      [event({ id: "berlin", all_day: true, start_at: at(0), end_at: at(24) })],
      [],
      DAY
    );

    expect(agenda.allDay.map((entry) => entry.id)).toEqual(["berlin"]);
    expect(agenda.timed).toHaveLength(0);
  });

  it("clamps an event that started yesterday to the day's own edges", () => {
    const overnight = event({
      id: "flight",
      start_at: new Date(2026, 8, 4, 22).toISOString(),
      end_at: at(2)
    });

    const [item] = buildDayAgenda([overnight], [], DAY).timed;
    expect(item).toMatchObject({ startMinutes: 0, endMinutes: 120 });
  });
});

describe("findUpNext", () => {
  const events = [
    event({ id: "past", start_at: at(8), end_at: at(9) }),
    event({ id: "now", start_at: at(9, 50), end_at: at(10, 30) }),
    event({ id: "later", start_at: at(11), end_at: at(12) })
  ];

  it("prefers the meeting already running", () => {
    const next = findUpNext(events, new Date(2026, 8, 5, 10, 0));
    expect(next?.event.id).toBe("now");
    expect(next?.live).toBe(true);
    expect(next?.minutesRemaining).toBe(30);
  });

  it("counts down to the next one once nothing is running", () => {
    const next = findUpNext(events, new Date(2026, 8, 5, 10, 45));
    expect(next?.event.id).toBe("later");
    expect(next?.minutesUntil).toBe(15);
  });

  it("stays quiet when the next meeting is beyond the horizon", () => {
    expect(findUpNext(events, new Date(2026, 8, 5, 6, 0), 60)).toBeNull();
  });

  it("never picks an all-day event, which cannot be counted down to", () => {
    const allDay = [event({ id: "berlin", all_day: true, start_at: at(0), end_at: at(24) })];
    expect(findUpNext(allDay, new Date(2026, 8, 5, 10, 0))).toBeNull();
  });
});

describe("layoutDay", () => {
  it("gives non-overlapping events the full width", () => {
    const positioned = layoutDay(
      [
        event({ id: "a", start_at: at(9), end_at: at(10) }),
        event({ id: "b", start_at: at(11), end_at: at(12) })
      ],
      DAY
    );

    expect(positioned.every((item) => item.lanes === 1 && item.lane === 0)).toBe(true);
  });

  it("splits an overlapping cluster into side-by-side lanes", () => {
    const positioned = layoutDay(
      [
        event({ id: "a", start_at: at(9), end_at: at(11) }),
        event({ id: "b", start_at: at(9, 30), end_at: at(10) }),
        event({ id: "c", start_at: at(9, 45), end_at: at(10, 30) })
      ],
      DAY
    );

    expect(positioned.map((item) => item.lane)).toEqual([0, 1, 2]);
    expect(new Set(positioned.map((item) => item.lanes))).toEqual(new Set([3]));
  });

  it("sizes each cluster on its own, so a quiet afternoon stays full width", () => {
    const positioned = layoutDay(
      [
        event({ id: "a", start_at: at(9), end_at: at(10) }),
        event({ id: "b", start_at: at(9, 30), end_at: at(10, 30) }),
        event({ id: "afternoon", start_at: at(15), end_at: at(16) })
      ],
      DAY
    );

    const afternoon = positioned.find((item) => item.event.id === "afternoon");
    expect(afternoon?.lanes).toBe(1);
  });

  it("reuses a lane freed by an event that already ended", () => {
    const positioned = layoutDay(
      [
        event({ id: "a", start_at: at(9), end_at: at(9, 30) }),
        event({ id: "b", start_at: at(9, 15), end_at: at(11) }),
        event({ id: "c", start_at: at(9, 45), end_at: at(10) })
      ],
      DAY
    );

    // `c` overlaps only `b`, so it may take the column `a` has vacated.
    expect(positioned.find((item) => item.event.id === "c")?.lane).toBe(0);
  });

  it("positions a block as a share of the day", () => {
    const [item] = layoutDay([event({ id: "a", start_at: at(6), end_at: at(12) })], DAY);
    expect(item.topPct).toBeCloseTo(25, 5);
    expect(item.heightPct).toBeCloseTo(25, 5);
  });
});

describe("layoutPlannedTasks", () => {
  it("uses the planned window when there is one", () => {
    const [item] = layoutPlannedTasks(
      [task({ id: "a", planned_start_time: "06:00", planned_end_time: "12:00" })],
      DAY
    );
    expect(item.topPct).toBeCloseTo(25, 5);
    expect(item.heightPct).toBeCloseTo(25, 5);
  });

  it("falls back to the estimate when only a start is set", () => {
    const [item] = layoutPlannedTasks(
      [task({ id: "a", planned_start_time: "09:00", estimated_minutes: 144 })],
      DAY
    );
    expect(item.heightPct).toBeCloseTo(10, 5);
  });

  it("ignores tasks with no time and tasks from other days", () => {
    const positioned = layoutPlannedTasks(
      [
        task({ id: "untimed" }),
        task({ id: "tomorrow", due_date: "2026-09-06", planned_start_time: "09:00" })
      ],
      DAY
    );
    expect(positioned).toHaveLength(0);
  });
});

describe("taskDraftFromEvent", () => {
  it("carries the meeting's slot and length onto the task", () => {
    const draft = taskDraftFromEvent(
      event({ id: "a", title: "Design review", start_at: at(14), end_at: at(15, 30) }),
      DAY
    );

    expect(draft).toMatchObject({
      title: "Design review",
      due_date: DAY,
      estimated_minutes: 90,
      planned_start_time: "14:00",
      planned_end_time: "15:30"
    });
  });

  it("leaves an all-day event unscheduled rather than inventing a 24-hour block", () => {
    const draft = taskDraftFromEvent(
      event({ id: "a", all_day: true, start_at: at(0), end_at: at(24) }),
      DAY
    );

    expect(draft.planned_start_time).toBeUndefined();
    expect(draft.estimated_minutes).toBeNull();
  });
});

describe("committedMinutes", () => {
  it("adds up back-to-back meetings", () => {
    expect(
      committedMinutes(
        [
          event({ id: "a", start_at: at(9), end_at: at(10) }),
          event({ id: "b", start_at: at(10), end_at: at(10, 30) })
        ],
        DAY
      )
    ).toBe(90);
  });

  it("counts double-booked hours once", () => {
    // Two meetings on top of each other still only cost you the hour you have.
    expect(
      committedMinutes(
        [
          event({ id: "a", start_at: at(9), end_at: at(10) }),
          event({ id: "b", start_at: at(9, 15), end_at: at(9, 45) })
        ],
        DAY
      )
    ).toBe(60);
  });

  it("ignores all-day events", () => {
    expect(
      committedMinutes(
        [event({ id: "berlin", all_day: true, start_at: at(0), end_at: at(24) })],
        DAY
      )
    ).toBe(0);
  });

  it("only counts the part of an overnight event that lands on this day", () => {
    expect(
      committedMinutes(
        [
          event({
            id: "flight",
            start_at: new Date(2026, 8, 4, 22).toISOString(),
            end_at: at(1)
          })
        ],
        DAY
      )
    ).toBe(60);
  });
});
