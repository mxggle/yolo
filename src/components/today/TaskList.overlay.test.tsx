import { act } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { render } from "../assistant/_render";
import { useAssistantStore } from "../../stores/assistantStore";
import { useTaskStore } from "../../stores/taskStore";
import type { ToolCallRecord } from "../../services/ai/assistant/agentTools/types";
import type { ChatMessage } from "../../services/ai/assistant/types";
import type { Task } from "../../types";
import { toDateKey } from "../../utils/date";
import { TaskList } from "./TaskList";

/**
 * The ghost-diff guarantee (W3 / milestone M2), asserted against the real
 * stores rather than mocks.
 *
 * This exists because the milestone's centerpiece could not be exercised in a
 * browser: outside Tauri there is no SQL plugin, so the app has no database and
 * no task list. These tests stand in for that missing manual check — they drive
 * `TaskList` through the exact state transition Apply produces and assert the
 * two properties the milestone promises:
 *
 *   1. a pending proposal renders **in final form** on the canvas, and
 *   2. applying it transitions **the same DOM node** — no unmount, no reflow.
 *
 * Property 2 is the one worth guarding: it is easy to regress by changing a
 * React key, and the failure (the list jumping under the cursor at the exact
 * moment the user commits) is exactly what the design is trying to avoid.
 */

const TODAY = toDateKey();

function task(overrides: Partial<Task> & { id: string; title: string }): Task {
  return {
    description: null,
    category_id: null,
    status: "todo",
    priority: "medium",
    estimated_minutes: 30,
    due_date: TODAY,
    template_id: null,
    planned_start_time: null,
    planned_end_time: null,
    sort_order: null,
    created_at: "2026-08-19T09:00:00.000Z",
    updated_at: "2026-08-19T09:00:00.000Z",
    completed_at: null,
    dropped_at: null,
    ...overrides
  };
}

function call(overrides: Partial<ToolCallRecord> & { id: string; name: string }): ToolCallRecord {
  return {
    args: {},
    category: "write",
    destructive: false,
    summary: "a change",
    status: "pending",
    ...overrides
  };
}

function message(calls: ToolCallRecord[]): ChatMessage {
  return {
    id: "m1",
    role: "assistant",
    content: "Here is what I would change.",
    createdAt: "2026-08-20T17:00:00.000Z",
    toolCalls: calls
  };
}

/** Seed both stores directly. Nothing here touches the DB — these are plain
 *  zustand state writes, which is why this runs without Tauri. */
function seed(tasks: Task[], calls: ToolCallRecord[]): void {
  useTaskStore.setState({
    tasks,
    allTasks: tasks,
    categories: [],
    selectedDate: TODAY
  });
  useAssistantStore.setState({ messages: [message(calls)] });
}

function titles(container: HTMLElement): string[] {
  return [...container.querySelectorAll("h3")].map((h) => h.textContent?.trim() ?? "");
}

/** The proposal frame for a given task title, or null. */
function frameFor(container: HTMLElement, title: string): HTMLElement | null {
  for (const frame of container.querySelectorAll<HTMLElement>("[data-pending]")) {
    if (frame.querySelector("h3")?.textContent?.trim() === title) return frame;
  }
  return null;
}

/**
 * The single row wrapper carrying `title`.
 *
 * Uniqueness is part of the assertion, not a convenience. When the ghost's key
 * does not carry over to the applied task, React unmounts the ghost and mounts
 * a new row — and `AnimatePresence` keeps the outgoing one in the DOM while it
 * exits, so *two* rows with this title exist for a moment. Returning the first
 * match would then hand back the stale ghost and every identity check would
 * pass regardless. Failing loudly on a second match is what makes this test
 * able to detect a broken key at all.
 */
function rowFor(container: HTMLElement, title: string): HTMLElement {
  const rows: HTMLElement[] = [];
  for (const heading of container.querySelectorAll("h3")) {
    if (heading.textContent?.trim() !== title) continue;
    const row = heading.closest<HTMLElement>("[data-pending], .rounded-xl");
    if (row) rows.push(row);
  }
  if (rows.length !== 1) {
    throw new Error(`expected exactly one row titled "${title}", found ${rows.length}`);
  }
  return rows[0];
}

beforeEach(() => {
  useAssistantStore.setState({ messages: [] });
  useTaskStore.setState({ tasks: [], allTasks: [], categories: [], selectedDate: TODAY });
});

describe("TaskList — ghost diff", () => {
  it("renders a proposed new task as a ghost row alongside real ones", () => {
    seed(
      [task({ id: "t1", title: "Ship onboarding redesign" })],
      [
        call({
          id: "c1",
          name: "create_task",
          args: { title: "Deck block", due_date: TODAY, estimated_minutes: 120 },
          summary: 'create "Deck block"'
        })
      ]
    );

    const container = render(<TaskList />);

    expect(titles(container)).toContain("Deck block");
    // The proposal is framed as pending; the untouched task is not.
    expect(frameFor(container, "Deck block")).not.toBeNull();
    expect(frameFor(container, "Ship onboarding redesign")).toBeNull();
  });

  it("frames an edit to an existing task in place, showing the proposed values", () => {
    seed(
      [task({ id: "t1", title: "Review Q3 metrics deck", estimated_minutes: 45 })],
      [
        call({
          id: "c1",
          name: "update_task",
          args: { task_id: "t1", estimated_minutes: 120 },
          summary: "re-estimate to 120m"
        })
      ]
    );

    const container = render(<TaskList />);

    // One row, not two: the proposal rides on the row it supersedes.
    expect(titles(container).filter((t) => t === "Review Q3 metrics deck")).toHaveLength(1);
    expect(frameFor(container, "Review Q3 metrics deck")).not.toBeNull();
  });

  it("never writes to the task store (invariant 10)", () => {
    const seeded = [task({ id: "t1", title: "Ship onboarding redesign" })];
    seed(seeded, [
      call({ id: "c1", name: "create_task", args: { title: "Deck block", due_date: TODAY } }),
      call({ id: "c2", name: "update_task", args: { task_id: "t1", estimated_minutes: 90 } })
    ]);

    render(<TaskList />);

    // The projection is visible on screen but the store is untouched: Apply
    // remains the only path to persistence.
    expect(useTaskStore.getState().allTasks).toEqual(seeded);
    expect(useTaskStore.getState().allTasks[0].estimated_minutes).toBe(30);
  });

  it("keeps the same DOM node when a proposed task is applied", () => {
    seed(
      [task({ id: "t1", title: "Ship onboarding redesign" })],
      [
        call({
          id: "c1",
          name: "create_task",
          args: { title: "Deck block", due_date: TODAY, estimated_minutes: 120 },
          summary: 'create "Deck block"'
        })
      ]
    );

    const container = render(<TaskList />);
    const ghost = rowFor(container, "Deck block");

    // Exactly what Apply produces: the call becomes executed with an undo op
    // naming the task it created, and that task appears in the store.
    act(() => {
      useTaskStore.setState((state) => ({
        tasks: [...state.tasks, task({ id: "new-1", title: "Deck block", estimated_minutes: 120 })],
        allTasks: [
          ...state.allTasks,
          task({ id: "new-1", title: "Deck block", estimated_minutes: 120 })
        ]
      }));
      useAssistantStore.setState({
        messages: [
          message([
            call({
              id: "c1",
              name: "create_task",
              args: { title: "Deck block", due_date: TODAY, estimated_minutes: 120 },
              summary: 'create "Deck block"',
              status: "executed",
              undo: { kind: "delete_task", taskId: "new-1" }
            })
          ])
        ]
      });
    });

    // Throws if Apply left a second row behind — see rowFor.
    const applied = rowFor(container, "Deck block");
    // Identity, not equality: the ghost resolved into the real row rather than
    // unmounting and remounting a stranger in its place.
    expect(applied).toBe(ghost);
    // And it is no longer advertised as pending.
    expect(applied.getAttribute("data-pending")).toBeNull();
  });

  it("keeps the same DOM node when an edit to an existing task is applied", () => {
    const before = task({ id: "t1", title: "Review Q3 metrics deck", estimated_minutes: 45 });
    seed(
      [before],
      [
        call({
          id: "c1",
          name: "update_task",
          args: { task_id: "t1", estimated_minutes: 120 },
          summary: "re-estimate to 120m"
        })
      ]
    );

    const container = render(<TaskList />);
    const ghost = rowFor(container, "Review Q3 metrics deck");

    act(() => {
      const after = { ...before, estimated_minutes: 120 };
      useTaskStore.setState({ tasks: [after], allTasks: [after] });
      useAssistantStore.setState({
        messages: [
          message([
            call({
              id: "c1",
              name: "update_task",
              args: { task_id: "t1", estimated_minutes: 120 },
              summary: "re-estimate to 120m",
              status: "executed",
              undo: { kind: "restore_task", taskId: "t1", before }
            })
          ])
        ]
      });
    });

    expect(rowFor(container, "Review Q3 metrics deck")).toBe(ghost);
  });
});
