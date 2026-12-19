import { describe, expect, it } from "vitest";
import { summarize } from "./dispatch";
import type { Reminder } from "./types";

function reminder(taskTitle: string, title: string, body: string): Reminder {
  return {
    id: taskTitle,
    kind: "start",
    taskId: taskTitle,
    dateKey: "2026-09-05",
    taskTitle,
    title,
    body,
    dueAt: 0,
    createdAt: 0,
    lastAlertedAt: 0,
    nudges: 0,
    poppedAt: 0,
    holdUntil: 0,
    seen: false
  };
}

describe("coalescing", () => {
  it("keeps the detail when only one reminder is speaking", () => {
    expect(summarize([reminder("Write the brief", "Ready to start", "Planned for 09:00.")])).toEqual(
      { title: "Ready to start · Write the brief", body: "Planned for 09:00." }
    );
  });

  it("collapses several into one message instead of one alert each", () => {
    // The screenshot that started this: four reminders, four cards. One now.
    const batch = ["Brief", "Standup", "Invoices", "Review"].map((name) =>
      reminder(name, "Ready to start", "Planned.")
    );
    expect(summarize(batch)).toEqual({
      title: "4 tasks need you",
      body: "Brief, Standup and 2 more."
    });
  });

  it("names both when there are exactly two", () => {
    const batch = ["Brief", "Standup"].map((name) => reminder(name, "Ready to start", "Planned."));
    expect(summarize(batch)).toEqual({ title: "2 tasks need you", body: "Brief, Standup." });
  });
});
