import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CalendarAccount, CalendarEventWithCalendar, Task } from "../../types";
import { toDateKey } from "../../utils/date";
import { TooltipProvider } from "../ui/Tooltip";

/**
 * A smoke test for the Calendar page: that it invites you to connect when
 * nothing is, and that once something is, the grid actually draws a week
 * without falling over on a real event and a real planned task.
 */

const TODAY = toDateKey();

function at(hours: number, minutes = 0): string {
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}

const account: CalendarAccount = {
  id: "cal",
  provider: "google",
  email: "harry@example.com",
  access_token: "token",
  refresh_token: "refresh",
  expires_at: null,
  scope: null,
  last_synced_at: null,
  last_error: null,
  created_at: at(0),
  updated_at: at(0)
};

const event: CalendarEventWithCalendar = {
  id: "cal:primary:e1",
  calendar_row_id: "cal:primary",
  account_id: "cal",
  event_id: "e1",
  title: "Design review",
  description: null,
  location: null,
  start_at: at(14),
  end_at: at(15),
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
  account_email: "harry@example.com"
};

const plannedTask: Task = {
  id: "t1",
  title: "Write the brief",
  description: null,
  category_id: null,
  status: "todo",
  priority: "medium",
  estimated_minutes: 60,
  due_date: TODAY,
  template_id: null,
  planned_start_time: "10:00",
  planned_end_time: "11:00",
  sort_order: null,
  created_at: at(0),
  updated_at: at(0),
  completed_at: null,
  dropped_at: null
};

async function mount({ connected }: { connected: boolean }) {
  vi.doMock("../../stores/calendarStore", () => ({
    useCalendarStore: (selector: (state: unknown) => unknown) =>
      selector({
        accounts: connected ? [account] : [],
        events: connected ? [event] : [],
        status: "idle",
        sync: () => Promise.resolve()
      })
  }));
  vi.doMock("../../stores/taskStore", () => ({
    useTaskStore: (selector: (state: unknown) => unknown) =>
      selector({ allTasks: connected ? [plannedTask] : [], categories: [] })
  }));
  vi.doMock("../../stores/settingsStore", () => ({
    useSettingsStore: (selector: (state: unknown) => unknown) =>
      selector({
        settings: {
          startWeekOnMonday: true,
          calendarShowDeclined: false,
          calendarShowAllDay: true,
          defaultCategoryId: "inbox"
        }
      })
  }));

  const { CalendarPage } = await import("./CalendarPage");
  render(
    <TooltipProvider>
      <CalendarPage />
    </TooltipProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.resetModules();
  vi.doUnmock("../../stores/calendarStore");
  vi.doUnmock("../../stores/taskStore");
  vi.doUnmock("../../stores/settingsStore");
});

describe("CalendarPage", () => {
  it("invites you to connect when no account is linked", async () => {
    await mount({ connected: false });

    expect(screen.getByText("No calendar connected yet")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Connect Google Calendar/ })).toBeTruthy();
  });

  it("draws the week, with commitments and planned work side by side", async () => {
    await mount({ connected: true });

    expect(screen.getByText("Design review")).toBeTruthy();
    expect(screen.getByTitle("Planned · Write the brief")).toBeTruthy();
    // Seven day columns means seven weekday headings.
    expect(screen.getAllByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/)).toHaveLength(7);
  });

  it("starts on the current range, so Today has nothing to jump back to", async () => {
    await mount({ connected: true });

    const today = screen.getByRole("button", { name: "Today" }) as HTMLButtonElement;
    expect(today.disabled).toBe(true);
  });
});
