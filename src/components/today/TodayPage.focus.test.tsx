import { beforeEach, describe, expect, it } from "vitest";
import { render } from "../assistant/_render";
import { useTaskStore } from "../../stores/taskStore";
import { useTimerStore } from "../../stores/timerStore";
import type { Task, TimeEntry } from "../../types";
import { toDateKey } from "../../utils/date";
import { TodayPage } from "./TodayPage";

/**
 * The focus stage is mounted on the *session*, not on the page.
 *
 * Promoting the running timer to the shell's `NowBar` cost Today the middle
 * rung of its ladder — glanceable bar → being in a session → full-screen zen —
 * and with it the clock faces and the ambient scene. This guards the shape of
 * the fix: a stage while a session runs, nothing at all when none does (an idle
 * stage would give back the dead space the dissolution reclaimed).
 *
 * Verified here rather than in a browser on purpose: outside Tauri there is no
 * SQL plugin, so a running session cannot be reached by driving the real app.
 */

const TODAY = toDateKey();

const task: Task = {
  id: "t1",
  title: "Ship onboarding redesign",
  description: null,
  category_id: null,
  status: "todo",
  priority: "medium",
  estimated_minutes: 120,
  due_date: TODAY,
  template_id: null,
  planned_start_time: null,
  planned_end_time: null,
  sort_order: null,
  created_at: "2026-08-29T09:00:00.000Z",
  updated_at: "2026-08-29T09:00:00.000Z",
  completed_at: null,
  dropped_at: null
};

const entry: TimeEntry = {
  id: "e1",
  task_id: "t1",
  start_at: "2026-08-29T09:00:00.000Z",
  end_at: null,
  duration_seconds: null,
  note: null,
  blocker: null,
  next_action: null,
  completion_rate: null,
  created_at: "2026-08-29T09:00:00.000Z",
  updated_at: "2026-08-29T09:00:00.000Z"
};

/** The stage's own control — the NowBar's expand button lives in the shell,
 *  which this page does not render, so this identifies the stage uniquely. */
function stage(container: HTMLElement): Element | null {
  return container.querySelector('[aria-label="Expand focus to full screen"]');
}

beforeEach(() => {
  useTimerStore.setState({ now: new Date("2026-08-29T10:00:00.000Z") });
  useTaskStore.setState({
    tasks: [task],
    allTasks: [task],
    categories: [],
    selectedDate: TODAY,
    focusedTask: null,
    activeEntry: null,
    todayEntries: [],
    closedTaskDurations: {}
  });
});

describe("TodayPage — the focus stage", () => {
  it("mounts no stage at all while nothing is running", () => {
    const container = render(<TodayPage />);
    expect(stage(container)).toBeNull();
    // Not merely "no expand button": `CurrentFocus` mounted with no session
    // renders its own idle panel, and that panel is exactly the dead space
    // promoting the timer to the NowBar was meant to reclaim. Assert the
    // component is absent, not just quiet.
    expect(container.textContent).not.toContain("Nothing running");
    // The work itself is still there — this is the whole page, not a swap.
    expect(container.textContent).toContain("Ship onboarding redesign");
  });

  it("gives a running session a stage of its own", () => {
    useTaskStore.setState({ focusedTask: task, activeEntry: entry });
    const container = render(<TodayPage />);
    expect(stage(container)).not.toBeNull();
  });

  it("keeps the task list beside the stage rather than replacing it", () => {
    useTaskStore.setState({ focusedTask: task, activeEntry: entry });
    const container = render(<TodayPage />);
    expect(stage(container)).not.toBeNull();
    expect(container.querySelector("h3")).not.toBeNull();
  });
});
