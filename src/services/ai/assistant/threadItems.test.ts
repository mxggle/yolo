import { describe, expect, it } from "vitest";
import {
  buildThreadItems,
  groupThreadItems,
  renderDayAggregate,
  summarizeDay,
  type ThreadItem
} from "./threadItems";
import type { ChatMessage } from "./types";
import type { DayBriefing } from "./dayBriefing";
import type { RestSession, TaskTimelineEventType, TaskTimelineEventWithTask } from "../../../types";

function message(id: string, at: string, role: "user" | "assistant" = "user"): ChatMessage {
  return { id, role, content: `msg ${id}`, createdAt: at };
}

function event(
  id: string,
  at: string,
  type: TaskTimelineEventType,
  title = "Write the spec"
): TaskTimelineEventWithTask {
  return {
    id,
    task_id: `task-${id}`,
    event_type: type,
    occurred_at: at,
    created_at: at,
    task_title: title,
    category_id: null,
    category_name: null,
    category_color: null
  };
}

function rest(id: string, startAt: string, endAt: string | null, seconds: number | null): RestSession {
  return {
    id,
    start_at: startAt,
    end_at: endAt,
    duration_seconds: seconds,
    trigger: "manual",
    created_at: startAt,
    updated_at: startAt
  };
}

const briefing: DayBriefing = {
  scheduledMinutes: 200,
  targetMinutes: 240,
  overcommitMinutes: 0,
  openCount: 5,
  doneCount: 1,
  backlogCount: 3,
  status: "balanced"
};

describe("buildThreadItems", () => {
  it("returns nothing when every source is empty", () => {
    expect(buildThreadItems({ messages: [], events: [], restSessions: [] })).toEqual([]);
  });

  it("merges every source into one chronological stream", () => {
    const items = buildThreadItems({
      messages: [message("m1", "2026-08-20T09:05:00.000Z"), message("m2", "2026-08-20T13:00:00.000Z")],
      events: [
        event("e1", "2026-08-20T09:10:00.000Z", "started"),
        event("e2", "2026-08-20T11:30:00.000Z", "completed")
      ],
      restSessions: [rest("r1", "2026-08-20T11:35:00.000Z", "2026-08-20T11:50:00.000Z", 900)],
      briefing: { date: "2026-08-20", at: "2026-08-20T00:00:00.000Z", briefing },
      debrief: { date: "2026-08-20", at: "2026-08-20T19:00:00.000Z", content: "A good day." }
    });

    expect(items.map((item) => item.kind)).toEqual([
      "briefing",
      "message",
      "event",
      "event",
      "rest",
      "message",
      "debrief"
    ]);
  });

  it("works with no messages at all — the day still reads as a timeline", () => {
    // The no-API-key case: the conversation half is empty, the day is not.
    const items = buildThreadItems({
      messages: [],
      events: [event("e1", "2026-08-20T09:10:00.000Z", "started")],
      restSessions: [rest("r1", "2026-08-20T10:00:00.000Z", null, null)]
    });
    expect(items.map((item) => item.kind)).toEqual(["event", "rest"]);
  });

  it("orders ties by kind: the day opens with its briefing and closes with its debrief", () => {
    const at = "2026-08-20T09:00:00.000Z";
    const items = buildThreadItems({
      messages: [message("m1", at)],
      events: [event("e1", at, "started")],
      restSessions: [],
      briefing: { date: "2026-08-20", at, briefing },
      debrief: { date: "2026-08-20", at, content: "done" }
    });
    expect(items.map((item) => item.kind)).toEqual(["briefing", "event", "message", "debrief"]);
  });

  it("keeps source order for same-kind items recorded in the same millisecond", () => {
    const at = "2026-08-20T09:00:00.000Z";
    const items = buildThreadItems({
      messages: [],
      events: [event("zzz", at, "paused"), event("aaa", at, "resumed")],
      restSessions: []
    });
    expect(items.map((item) => item.id)).toEqual(["event-zzz", "event-aaa"]);
  });

  it("sorts an unparsable timestamp to the end instead of burying it at the top", () => {
    const items = buildThreadItems({
      messages: [message("m1", "not-a-date"), message("m2", "2026-08-20T09:00:00.000Z")],
      events: [],
      restSessions: []
    });
    expect(items.map((item) => item.id)).toEqual(["message-m2", "message-m1"]);
  });

  it("derives a rest duration when the row has none", () => {
    const [item] = buildThreadItems({
      messages: [],
      events: [],
      restSessions: [rest("r1", "2026-08-20T10:00:00.000Z", "2026-08-20T10:10:00.000Z", null)]
    });
    expect(item).toMatchObject({ kind: "rest", seconds: 600 });
  });

  it("leaves a running rest open-ended", () => {
    const [item] = buildThreadItems({
      messages: [],
      events: [],
      restSessions: [rest("r1", "2026-08-20T10:00:00.000Z", null, null)]
    });
    expect(item).toMatchObject({ kind: "rest", endAt: null, seconds: null });
  });
});

describe("groupThreadItems", () => {
  it("packs consecutive system facts into one group and leaves messages alone", () => {
    const items = buildThreadItems({
      messages: [message("m1", "2026-08-20T09:00:00.000Z"), message("m2", "2026-08-20T12:00:00.000Z")],
      events: [
        event("e1", "2026-08-20T10:00:00.000Z", "started"),
        event("e2", "2026-08-20T10:30:00.000Z", "paused"),
        event("e3", "2026-08-20T11:00:00.000Z", "resumed")
      ],
      restSessions: []
    });

    const groups = groupThreadItems(items);
    expect(groups.map((group) => group.kind)).toEqual(["message", "system", "message"]);
    expect(groups[1].kind === "system" && groups[1].items).toHaveLength(3);
  });

  it("gives every group a stable, unique key", () => {
    const groups = groupThreadItems(
      buildThreadItems({
        messages: [message("m1", "2026-08-20T09:00:00.000Z")],
        events: [event("e1", "2026-08-20T10:00:00.000Z", "started")],
        restSessions: []
      })
    );
    expect(new Set(groups.map((group) => group.id)).size).toBe(groups.length);
  });

  it("returns nothing for an empty stream", () => {
    expect(groupThreadItems([])).toEqual([]);
  });
});

describe("summarizeDay / renderDayAggregate", () => {
  const items: ThreadItem[] = buildThreadItems({
    messages: [message("m1", "2026-08-20T09:00:00.000Z")],
    events: [
      event("e1", "2026-08-20T09:10:00.000Z", "started", "Write the spec"),
      event("e2", "2026-08-20T10:00:00.000Z", "paused", "Write the spec"),
      event("e3", "2026-08-20T10:20:00.000Z", "resumed", "Write the spec"),
      event("e4", "2026-08-20T11:00:00.000Z", "completed", "Write the spec"),
      event("e5", "2026-08-20T11:05:00.000Z", "dropped", "Reply to Ana")
    ],
    restSessions: [rest("r1", "2026-08-20T11:10:00.000Z", "2026-08-20T11:25:00.000Z", 900)]
  });

  it("counts the day deterministically, ignoring the conversation", () => {
    const aggregate = summarizeDay(items);
    expect(aggregate).toMatchObject({
      started: 1,
      paused: 1,
      resumed: 1,
      completed: 1,
      dropped: 1,
      restCount: 1,
      restSeconds: 900,
      completedTitles: ["Write the spec"],
      droppedTitles: ["Reply to Ana"]
    });
  });

  it("reports the latest system fact as the last activity", () => {
    expect(summarizeDay(items).lastActivity?.text).toBe("took a break");
  });

  it("renders counts and titles the model only has to narrate", () => {
    const rendered = renderDayAggregate(summarizeDay(items));
    expect(rendered).toContain("1 started, 1 resumed, 1 paused, 1 completed, 1 dropped");
    expect(rendered).toContain('Finished: "Write the spec"');
    expect(rendered).toContain("Breaks: 1 (15m total)");
    expect(rendered).toContain("do not recalculate");
  });

  it("costs zero tokens on a day where nothing happened", () => {
    const quiet = buildThreadItems({
      messages: [message("m1", "2026-08-20T09:00:00.000Z")],
      events: [],
      restSessions: []
    });
    expect(renderDayAggregate(summarizeDay(quiet))).toBe("");
  });
});
