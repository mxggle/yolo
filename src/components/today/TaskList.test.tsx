import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarEventWithCalendar, Task } from "../../types";
import { toDateKey } from "../../utils/date";
import { TooltipProvider } from "../ui/Tooltip";

/**
 * Today's list is where the two halves of the day meet, so these cover the
 * seam: that a meeting and a task land in one time-ordered list, that events
 * never look like tasks, and that turning the calendar off leaves the list
 * exactly as it was before any of this existed.
 *
 * The task card is stubbed to a title — what it renders is its own test's job.
 */
vi.mock("./TaskCard", () => ({
  TaskCard: ({ task }: { task: Task }) => <div data-kind="task">{task.title}</div>
}));

const TODAY = toDateKey();

function at(hours: number, minutes = 0): string {
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}

function task(overrides: Partial<Task> & { id: string }): Task {
  return {
    title: "A task",
    description: null,
    category_id: null,
    status: "todo",
    priority: "medium",
    estimated_minutes: null,
    due_date: TODAY,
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

function event(
  overrides: Partial<CalendarEventWithCalendar> & { id: string }
): CalendarEventWithCalendar {
  return {
    calendar_row_id: "cal:primary",
    account_id: "cal",
    event_id: overrides.id,
    title: "Standup",
    description: null,
    location: null,
    start_at: at(9),
    end_at: at(9, 30),
    all_day: false,
    status: "confirmed",
    html_link: null,
    meeting_url: null,
    organizer: null,
    attendee_count: 3,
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

type Options = {
  tasks?: Task[];
  events?: CalendarEventWithCalendar[];
  showInToday?: boolean;
};

async function mount({ tasks = [], events = [], showInToday = true }: Options) {
  vi.doMock("../../stores/taskStore", () => ({
    useTaskStore: Object.assign(
      (selector: (state: unknown) => unknown) => selector({ tasks, categories: [] }),
      { getState: () => ({ tasks, categories: [] }) }
    )
  }));
  vi.doMock("../../stores/calendarStore", () => ({
    useCalendarStore: (selector: (state: unknown) => unknown) => selector({ events })
  }));
  vi.doMock("../../stores/settingsStore", () => ({
    useSettingsStore: (selector: (state: unknown) => unknown) =>
      selector({
        settings: {
          calendarShowInToday: showInToday,
          calendarShowDeclined: false,
          calendarShowAllDay: true,
          defaultCategoryId: "inbox"
        }
      })
  }));

  const { TaskList } = await import("./TaskList");
  render(
    <TooltipProvider>
      <TaskList />
    </TooltipProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.resetModules();
  vi.doUnmock("../../stores/taskStore");
  vi.doUnmock("../../stores/calendarStore");
  vi.doUnmock("../../stores/settingsStore");
});

describe("TaskList with a connected calendar", () => {
  it("orders meetings and time-boxed tasks by when they happen", async () => {
    await mount({
      tasks: [
        task({ id: "t-late", title: "Afternoon writing", planned_start_time: "14:00" }),
        task({ id: "t-early", title: "Morning review", planned_start_time: "08:00" })
      ],
      events: [event({ id: "e1", title: "Standup" })]
    });

    const rendered = screen.getAllByText(/Morning review|Standup|Afternoon writing/);
    expect(rendered.map((node) => node.textContent)).toEqual([
      "Morning review",
      "Standup",
      "Afternoon writing"
    ]);
  });

  it("keeps untimed work in its own band below the day's spine", async () => {
    await mount({
      tasks: [task({ id: "t1", title: "Whenever" })],
      events: [event({ id: "e1" })]
    });

    expect(screen.getByText("Anytime")).toBeTruthy();
  });

  it("does not announce an Anytime band when there is nothing timed", async () => {
    await mount({ tasks: [task({ id: "t1", title: "Whenever" })] });
    expect(screen.queryByText("Anytime")).toBeNull();
  });

  it("offers to track a meeting as a focus session", async () => {
    await mount({ events: [event({ id: "e1" })] });
    expect(screen.getByLabelText("Track this as a focus session")).toBeTruthy();
  });

  it("shows a join button only when there is a call to join", async () => {
    await mount({
      events: [
        event({ id: "e1" }),
        event({ id: "e2", title: "Design", meeting_url: "https://meet.google.com/x" })
      ]
    });

    expect(screen.getAllByLabelText("Join the call")).toHaveLength(1);
  });

  it("renders all-day events as a band, not as a midnight appointment", async () => {
    await mount({
      events: [event({ id: "e1", title: "Berlin", all_day: true, start_at: at(0), end_at: at(23, 59) })]
    });

    const banner = screen.getByTitle("Berlin · Work");
    expect(within(banner).getByText("Berlin")).toBeTruthy();
  });

  it("leaves the list untouched when Today is set to hide the calendar", async () => {
    await mount({
      tasks: [task({ id: "t1", title: "Only work" })],
      events: [event({ id: "e1", title: "Standup" })],
      showInToday: false
    });

    expect(screen.queryByText("Standup")).toBeNull();
    expect(screen.getByText("Only work")).toBeTruthy();
  });

  it("still invites a first task when the day is genuinely empty", async () => {
    await mount({});
    expect(screen.getByText("What do you want to move forward today?")).toBeTruthy();
  });
});
