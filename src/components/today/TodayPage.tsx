import { useTaskStore } from "../../stores/taskStore";
import { useUiStore } from "../../stores/uiStore";
import { AddTaskForm } from "./AddTaskForm";
import { CurrentFocus } from "./CurrentFocus";
import { DayHeader } from "./DayHeader";
import { TaskList } from "./TaskList";
import { TodaySummary } from "./TodaySummary";

/**
 * Today, after W5.
 *
 * The page has been dissolving pane by pane, and this is the last of it. Focus
 * left in W4 — the running timer is the shell's `NowBar`, visible from every
 * canvas tab. The **Log leaves here in W5**: the thread now merges task
 * lifecycle events, breaks, the day's opening shape and its debrief into the
 * conversation itself (`threadItems.ts`), so the day's narrative is read where
 * the day is discussed, and scrolling back through the conversation is how you
 * see how the day actually went. Entry-level detail (durations, notes) lives on
 * My Day, which covers any date rather than just this one.
 *
 * What is left is the work itself: the day's numbers, and the task list. The
 * `CollapsiblePane` chrome and the `todayPanes` state that drove it are gone —
 * a pane whose collapse control empties the canvas is not a feature.
 *
 * **The focus stage came back.** Promoting the running timer to the shell's
 * `NowBar` made it visible everywhere, but it also removed the middle rung of a
 * three-rung ladder: glanceable (the bar) → *being in a session* → immersive
 * (`FocusZenOverlay`). The middle rung is where the focus actually happens, and
 * it is where the clock faces and the ambient scene live. So while a session is
 * running Today gives it a stage again — beside the work rather than squeezed
 * into a third of it, which is what the old three-pane row did. Nothing is
 * running, nothing is rendered: the bar already says so, and an idle stage
 * would be the dead space the dissolution was meant to reclaim.
 */
export function TodayPage() {
  // The stage is mounted on the session, not on the page: no focused task, no
  // stage. `CurrentFocus` would otherwise render its own idle state, which the
  // NowBar now covers ("Nothing running · Up next …").
  const focusedTask = useTaskStore((state) => state.focusedTask);
  const setFocusZen = useUiStore((state) => state.setFocusZen);

  return (
    // The day header sits on the aurora canvas; below it the work floats as a
    // single card, so the wash still shows through around the surface instead
    // of the page reading as one partitioned sheet.
    <div className="flex h-full flex-col overflow-hidden">
      <DayHeader />
      {/* A container, not a viewport query: the canvas's width is set by the
          shell (the Thread column takes a variable bite out of it), so the
          split has to be decided by this row's own size. Below the threshold
          the stage stacks above the work instead of crushing both. */}
      <div className="@container flex min-h-0 flex-1 overflow-hidden px-5 pb-4">
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden @[900px]:flex-row">
          {focusedTask ? (
            <div className="min-h-0 shrink-0 overflow-hidden @[900px]:w-[420px]">
              <CurrentFocus onExpand={() => setFocusZen(true)} celebrate={false} />
            </div>
          ) : null}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/70 bg-surface/80 shadow-card backdrop-blur-sm">
            {/* Summary is sticky at the top; the task list scrolls beneath it.
                A query container, as the pane was: task cards and the summary
                scorecard adapt to this surface's width, not the viewport's —
                the stage beside it takes a variable bite out of the row. */}
            <div className="@container min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
              <TodaySummary />
              <div className="p-4">
                <AddTaskForm />
                <TaskList />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
