import { beforeEach, describe, expect, it } from "vitest";
import { activeReminders, useReminderStore } from "./reminderStore";
import type { ReminderSignal } from "../services/reminders/types";

function signal(id: string, body = "Planned for 09:00."): ReminderSignal {
  return {
    id,
    kind: "start",
    taskId: id,
    dateKey: "2026-09-05",
    taskTitle: id,
    title: "Ready to start",
    body,
    dueAt: 1_000
  };
}

const reset = () =>
  useReminderStore.setState({
    reminders: [],
    mutedUntil: 0,
    inboxOpen: false,
    lastDispatchAt: 0,
    focusedReminderId: null
  });

describe("the reminder inbox", () => {
  beforeEach(reset);

  it("adds what is new, refreshes what persists, and drops what no longer holds", () => {
    const store = useReminderStore.getState();
    store.sync([signal("a"), signal("b")], 1_000);
    expect(useReminderStore.getState().reminders.map((r) => r.id)).toEqual(["a", "b"]);

    // The user acted on "b"; "a" is now 12 minutes late, so its copy changes
    // but its bookkeeping — nudge count, snooze — must survive.
    useReminderStore.getState().noteAlert(["a"], 2_000);
    useReminderStore.getState().sync([signal("a", "12 min late.")], 3_000);

    const [a, ...rest] = useReminderStore.getState().reminders;
    expect(rest).toEqual([]);
    expect(a.body).toBe("12 min late.");
    expect(a.nudges).toBe(1);
    expect(a.createdAt).toBe(1_000);
  });

  it("counts a silent nudge for the backoff without popping the card", () => {
    const store = useReminderStore.getState();
    store.sync([signal("a")], 1_000);
    useReminderStore.getState().noteAlert(["a"], 2_000, []);

    const [a] = useReminderStore.getState().reminders;
    expect(a.nudges).toBe(1);
    expect(a.poppedAt).toBe(0);
  });

  it("keeps a snoozed reminder listed but out of the badge, with a fresh ladder", () => {
    const store = useReminderStore.getState();
    store.sync([signal("a")], 1_000);
    useReminderStore.getState().noteAlert(["a"], 2_000);
    useReminderStore.getState().snooze("a", 30);

    const state = useReminderStore.getState();
    expect(state.reminders).toHaveLength(1);
    expect(state.reminders[0].nudges).toBe(0);
    expect(activeReminders(state.reminders, state.mutedUntil, Date.now())).toEqual([]);
    expect(
      activeReminders(state.reminders, state.mutedUntil, Date.now() + 31 * 60_000)
    ).toHaveLength(1);
  });

  it("hides everything behind a blanket pause without losing it", () => {
    const store = useReminderStore.getState();
    store.sync([signal("a"), signal("b")], 1_000);
    useReminderStore.getState().muteFor(60);

    const state = useReminderStore.getState();
    expect(state.reminders).toHaveLength(2);
    expect(activeReminders(state.reminders, state.mutedUntil)).toEqual([]);

    useReminderStore.getState().clearMute();
    const resumed = useReminderStore.getState();
    expect(activeReminders(resumed.reminders, resumed.mutedUntil)).toHaveLength(2);
  });

  it("marks everything seen when the inbox is opened", () => {
    const store = useReminderStore.getState();
    store.sync([signal("a"), signal("b")], 1_000);
    expect(useReminderStore.getState().reminders.every((r) => r.seen)).toBe(false);

    useReminderStore.getState().setInboxOpen(true);
    expect(useReminderStore.getState().reminders.every((r) => r.seen)).toBe(true);
  });
});
