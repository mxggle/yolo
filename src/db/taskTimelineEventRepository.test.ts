import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  select: vi.fn()
}));

vi.mock("./client", () => ({
  getDatabase: vi.fn(async () => ({
    execute: mocks.execute,
    select: mocks.select
  }))
}));

import { taskTimelineEventRepository } from "./taskTimelineEventRepository";

describe("taskTimelineEventRepository", () => {
  beforeEach(() => {
    mocks.execute.mockReset();
    mocks.select.mockReset();
  });

  it("persists an immutable task lifecycle event at the supplied timestamp", async () => {
    const occurredAt = "2026-07-10T07:54:00.000Z";
    const event = await taskTimelineEventRepository.record("task-1", "paused", occurredAt);

    expect(event).toMatchObject({
      task_id: "task-1",
      event_type: "paused",
      occurred_at: occurredAt,
      created_at: occurredAt
    });
    expect(mocks.execute).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO task_timeline_events"),
      [event.id, "task-1", "paused", occurredAt, occurredAt]
    );
  });

  it("loads a day's events in chronological order with task display data", async () => {
    mocks.select.mockResolvedValueOnce([]);

    await taskTimelineEventRepository.getEventsForDate("2026-07-10");

    expect(mocks.select).toHaveBeenCalledWith(
      expect.stringContaining("ORDER BY task_timeline_events.occurred_at ASC"),
      expect.any(Array)
    );
  });
});
