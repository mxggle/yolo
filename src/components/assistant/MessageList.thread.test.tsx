import { beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { render } from "./_render";
import { useAssistantStore } from "../../stores/assistantStore";
import { useRestStore } from "../../stores/restStore";
import { useSettingsStore } from "../../stores/settingsStore";
import { useTaskStore } from "../../stores/taskStore";
import type { ChatMessage } from "../../services/ai/assistant/types";
import type { RestSession, TaskTimelineEventType, TaskTimelineEventWithTask } from "../../types";
import { MessageList } from "./MessageList";

// The thread reads the day's debrief from the database; outside Tauri there is
// none. The repository is stubbed so these tests exercise the merge and the
// rendering, which is the part that has to keep working without a key.
vi.mock("../../db/debriefRepository", () => ({
  debriefRepository: { getForDate: vi.fn(async () => null) }
}));

/**
 * Thread = the day (W5, milestone M3).
 *
 * These tests stand in for a manual check that cannot be made in a browser:
 * outside Tauri there is no SQL plugin, so the app has no database, no task
 * list and no timeline. They drive `MessageList` against the real stores and
 * assert the two promises of the milestone:
 *
 *   1. a manual action (finishing a task) appears in the thread, and
 *   2. **with no API key configured the thread is still a complete day
 *      timeline** — the conversation half is empty, the day half is not.
 */

// jsdom implements no scrolling; the list pins itself to the bottom on every
// append. A no-op is enough — these tests assert content, never geometry.
Element.prototype.scrollIntoView = function scrollIntoView() {};

const TODAY = "2026-08-20";

function message(id: string, at: string, content: string, role: "user" | "assistant" = "user"): ChatMessage {
  return { id, role, content, createdAt: at };
}

function event(
  id: string,
  at: string,
  type: TaskTimelineEventType,
  title: string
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

function rest(id: string, startAt: string, endAt: string | null): RestSession {
  return {
    id,
    start_at: startAt,
    end_at: endAt,
    duration_seconds: endAt ? 900 : null,
    trigger: "manual",
    created_at: startAt,
    updated_at: startAt
  };
}

/** Mount the thread and settle the async debrief lookup before asserting. */
async function threadText(): Promise<string> {
  // The outer async act() also covers the debrief lookup resolving a microtask
  // after mount, which would otherwise land outside act.
  let container!: HTMLElement;
  await act(async () => {
    container = render(<MessageList />);
  });
  return container.textContent ?? "";
}

function setKey(key: string): void {
  useSettingsStore.setState((state) => ({ settings: { ...state.settings, aiApiKey: key } }));
}

beforeEach(() => {
  useAssistantStore.setState({ messages: [], status: "idle", error: null, steps: [] });
  useTaskStore.setState({
    tasks: [],
    allTasks: [],
    backlogTasks: [],
    categories: [],
    todayTimelineEvents: [],
    selectedDate: TODAY
  });
  useRestStore.setState({ todayRestSessions: [] });
  setKey("");
});

describe("MessageList — the thread carries the day", () => {
  it("shows a full day timeline with no API key configured", async () => {
    useTaskStore.setState({
      todayTimelineEvents: [
        event("e1", "2026-08-20T09:10:00.000Z", "started", "Write the spec"),
        event("e2", "2026-08-20T10:40:00.000Z", "paused", "Write the spec"),
        event("e3", "2026-08-20T11:30:00.000Z", "completed", "Write the spec")
      ]
    });
    useRestStore.setState({
      todayRestSessions: [rest("r1", "2026-08-20T10:45:00.000Z", "2026-08-20T11:00:00.000Z")]
    });

    const text = await threadText();

    expect(text).toContain("Started");
    expect(text).toContain("Paused");
    expect(text).toContain("Finished");
    expect(text).toContain("Break");
    expect(text).toContain("Write the spec");
    // The key prompt is a line inside the thread now, not a takeover.
    expect(text).not.toContain("Connect an API key to begin");
    expect(text).toContain("Connect an API key");
  });

  it("keeps the full-page empty state when there is no day and no conversation", async () => {
    const text = await threadText();
    expect(text).toContain("Connect an API key to begin");
  });

  it("shows a manual completion as a thread entry", async () => {
    setKey("sk-test");
    useAssistantStore.setState({
      messages: [message("m1", "2026-08-20T09:00:00.000Z", "Plan my morning")]
    });

    const before = await threadText();
    expect(before).not.toContain("Finished");

    // What `taskStore.refresh()` does after a task is completed by hand.
    act(() => {
      useTaskStore.setState({
        todayTimelineEvents: [event("e1", "2026-08-20T11:30:00.000Z", "completed", "Write the spec")]
      });
    });

    const after = await threadText();
    expect(after).toContain("Finished");
    expect(after).toContain("Write the spec");
  });

  it("interleaves system lines with the conversation in time order", async () => {
    setKey("sk-test");
    useAssistantStore.setState({
      messages: [
        message("m1", "2026-08-20T09:00:00.000Z", "Plan my morning"),
        message("m2", "2026-08-20T12:00:00.000Z", "How did that go?")
      ]
    });
    useTaskStore.setState({
      todayTimelineEvents: [event("e1", "2026-08-20T10:00:00.000Z", "started", "Write the spec")]
    });

    const text = await threadText();
    expect(text.indexOf("Plan my morning")).toBeLessThan(text.indexOf("Started"));
    expect(text.indexOf("Started")).toBeLessThan(text.indexOf("How did that go?"));
  });

  it("opens the day with a briefing divider once the day has anything in it", async () => {
    setKey("sk-test");
    useTaskStore.setState({
      todayTimelineEvents: [event("e1", "2026-08-20T10:00:00.000Z", "started", "Write the spec")]
    });

    const text = await threadText();
    expect(text).toMatch(/tasks? open/);
  });
});
