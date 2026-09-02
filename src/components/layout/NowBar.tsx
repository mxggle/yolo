import { AnimatePresence, useReducedMotion } from "framer-motion";
import { Check, Coffee, Maximize2, Pause, Play, Plus, RotateCcw, Timer } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getRestElapsedSeconds, useRestStore } from "../../stores/restStore";
import { useSettingsStore } from "../../stores/settingsStore";
import { useTaskStore } from "../../stores/taskStore";
import { getLiveTaskSeconds, useTimerStore } from "../../stores/timerStore";
import { useUiStore } from "../../stores/uiStore";
import { cn } from "../../utils/cn";
import { toDateKey } from "../../utils/date";
import { formatTimerCompact } from "../../utils/duration";
import { CELEBRATION_MS, CELEBRATION_MS_REDUCED } from "../../utils/motion";
import { partitionTodayTasks } from "../../utils/taskGrouping";
import { AmbientControls } from "../ambient/AmbientControls";
import { FocusCelebration } from "../today/FocusCelebration";
import { StopSessionDialog } from "../today/StopSessionDialog";
import { Button } from "../ui/Button";
import { CategoryDot } from "../ui/CategoryDot";
import { IconButton } from "../ui/IconButton";
import { Tooltip } from "../ui/Tooltip";

/**
 * The **Now bar** (W4, docs/agent-first-plan.md §3).
 *
 * The running timer is the product's heartbeat, not a pane inside one page.
 * This is the shell-level strip that carries it: what is running, how long it
 * has been running, and the controls that change that — present on every canvas
 * tab and in both shell modes, so "make your time count" is never more than one
 * click away from wherever you are.
 *
 * It is the *compact* half of a pair. The expanded surfaces are the zen
 * overlays (`FocusZenOverlay` / `RestOverlay`), which this bar's expand control
 * opens; the ambient scene and the big clock live there.
 *
 * Motion: nothing animates on state change here except the celebration, which
 * is the existing earned-joy layer moved, not a new one. The elapsed readout
 * ticks from `timerStore`; the bar itself holds still.
 */
/**
 * Slots for the shell's own top-strip controls. The Now bar *is* the top strip
 * — it carries the window drag region and the controls that used to sit in a
 * separate band beneath it — so anything that belongs on that line comes in
 * here rather than stacking a second 44px row under the first.
 */
export function NowBar({ leading, trailing }: { leading?: ReactNode; trailing?: ReactNode } = {}) {
  const focusedTask = useTaskStore((state) => state.focusedTask);
  const activeEntry = useTaskStore((state) => state.activeEntry);
  const closedTaskDurations = useTaskStore((state) => state.closedTaskDurations);
  const categories = useTaskStore((state) => state.categories);
  const pauseActiveTask = useTaskStore((state) => state.pauseActiveTask);
  const resumeTask = useTaskStore((state) => state.resumeTask);
  const rest = useRestStore((state) => state.rest);
  const startRest = useRestStore((state) => state.startRest);
  const maybeAutoRestAfter = useRestStore((state) => state.maybeAutoRestAfter);
  const restEnabled = useSettingsStore((state) => state.settings.restEnabled);
  const setFocusZen = useUiStore((state) => state.setFocusZen);
  const setRestZen = useUiStore((state) => state.setRestZen);
  const now = useTimerStore((state) => state.now);
  const reduce = useReducedMotion();

  const [stopOpen, setStopOpen] = useState(false);
  // Holds the finished session length while the payoff plays — it has to
  // survive the store clearing the focused task on "done".
  const [celebration, setCelebration] = useState<{ seconds: number } | null>(null);

  const elapsedSeconds = focusedTask
    ? getLiveTaskSeconds(focusedTask.id, activeEntry, closedTaskDurations, now)
    : 0;
  const elapsedRef = useRef(0);
  elapsedRef.current = elapsedSeconds;

  useEffect(() => {
    if (!celebration) return;
    const timer = setTimeout(
      () => setCelebration(null),
      reduce ? CELEBRATION_MS_REDUCED : CELEBRATION_MS
    );
    return () => clearTimeout(timer);
  }, [celebration, reduce]);

  const isRunning = Boolean(focusedTask && activeEntry && activeEntry.task_id === focusedTask.id);
  const estimateSeconds = (focusedTask?.estimated_minutes ?? 0) * 60;
  const overrun = estimateSeconds > 0 && elapsedSeconds > estimateSeconds;
  const category = focusedTask
    ? categories.find((item) => item.id === focusedTask.category_id)
    : undefined;

  return (
    <>
      <div
        className={cn(
          // A query container: the bar spans Thread + Canvas, so its width is
          // the window's *minus* the sidebar — and the sidebar collapses. The
          // optional bits below (the category chip) are dropped on the bar's
          // own width rather than the viewport's, which was off by up to 132px.
          "@container relative z-10 flex h-11 shrink-0 items-center gap-2 border-b border-border/70 px-3",
          "bg-surface/80 backdrop-blur-sm"
        )}
        aria-label="Now"
      >
        {/* The window's drag handle. It sits behind the row's controls (they
            paint above it in the flex flow), so empty space in the bar still
            moves the window — which it must, because this bar replaced the
            bare strip that used to own that job. */}
        <div
          data-tauri-drag-region
          className="absolute inset-0"
          aria-hidden="true"
        />
        {leading}
        {rest ? (
          <RestNow onExpand={() => setRestZen(true)} />
        ) : focusedTask ? (
          <>
            {/* Identity, as one shrinkable group. The readouts inside it can't
                shrink individually (a clipped clock is unreadable), so grouping
                them is what keeps them from shoving the controls out of the bar
                and off the window — the shell clips, so those buttons would be
                gone rather than merely tight. */}
            <NowIdentity>
              <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                <span
                  className={cn(
                    "relative inline-flex h-2 w-2 rounded-full",
                    isRunning ? (overrun ? "bg-warning" : "bg-primary") : "bg-muted-foreground/40"
                  )}
                />
              </span>
              <span className="text-micro shrink-0 font-semibold uppercase text-muted-foreground">
                {isRunning ? "In session" : "Paused"}
              </span>
              <span className="min-w-0 truncate text-sm font-medium text-foreground">
                {focusedTask.title}
              </span>
              <span className="hidden shrink-0 items-center gap-1.5 text-xs text-muted-foreground @[900px]:inline-flex">
                <CategoryDot color={category?.color} />
                {category?.name ?? "Inbox"}
              </span>
              <span
                className={cn(
                  "shrink-0 font-mono text-sm tabular-nums",
                  overrun ? "text-warning-soft-foreground" : "text-foreground"
                )}
                role="timer"
                aria-label="Time on this task"
              >
                {formatTimerCompact(elapsedSeconds)}
                {estimateSeconds > 0 ? (
                  <span className="text-muted-foreground"> / {formatTimerCompact(estimateSeconds)}</span>
                ) : null}
              </span>
            </NowIdentity>

            <div className="flex shrink-0 items-center gap-1">
              <AmbientControls align="end" />
              {restEnabled ? (
                <Tooltip content="Take a break" side="top">
                  <IconButton
                    icon={Coffee}
                    label="Take a break"
                    variant="ghost"
                    size="sm"
                    onClick={() => void startRest()}
                  />
                </Tooltip>
              ) : null}
              {isRunning ? (
                <Button size="sm" variant="secondary" onClick={() => void pauseActiveTask()}>
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </Button>
              ) : (
                <Button size="sm" variant="primary" onClick={() => void resumeTask(focusedTask.id)}>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Resume
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={() => setStopOpen(true)}>
                <Check className="h-3.5 w-3.5" />
                Done
              </Button>
              <Tooltip content="Full-screen focus" side="top">
                <IconButton
                  icon={Maximize2}
                  label="Expand focus to full screen"
                  variant="ghost"
                  size="sm"
                  onClick={() => setFocusZen(true)}
                />
              </Tooltip>
            </div>
          </>
        ) : (
          <IdleNow onStartRest={restEnabled ? () => void startRest() : undefined} />
        )}
        {trailing}
      </div>

      {/* The earned payoff, promoted with the bar: full-screen rather than
          inside a pane, since the bar has no stage of its own to sit on. */}
      <AnimatePresence>
        {celebration ? (
          <div className="pointer-events-none fixed inset-0 z-50">
            <FocusCelebration seconds={celebration.seconds} />
          </div>
        ) : null}
      </AnimatePresence>

      <StopSessionDialog
        open={stopOpen}
        onOpenChange={setStopOpen}
        getElapsedSeconds={() => elapsedRef.current}
        onDone={(seconds) => {
          setCelebration({ seconds });
          maybeAutoRestAfter(seconds);
        }}
      />
    </>
  );
}

/**
 * The bar's left half: what is running, said in as many words as fit.
 *
 * Everything in here is allowed to be clipped; nothing to the right of it is.
 * `flex-1` + `min-w-0` makes this group absorb the whole shortfall at narrow
 * widths, so the transport controls keep their place instead of being pushed
 * past the window edge (the shell is `overflow-hidden` — pushed means gone).
 */
function NowIdentity({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
      {children}
    </div>
  );
}

/**
 * Nothing running. The bar keeps its place rather than disappearing — a
 * transport that comes and goes is one you stop trusting to be there — and
 * offers the one thing worth offering here: start the next thing.
 */
function IdleNow({ onStartRest }: { onStartRest?: () => void }) {
  const tasks = useTaskStore((state) => state.tasks);
  const startTask = useTaskStore((state) => state.startTask);

  const next = useMemo(() => {
    const { overdue, today } = partitionTodayTasks(tasks, toDateKey());
    return (
      [...overdue, ...today].find(
        (task) => task.status !== "done" && task.status !== "dropped"
      ) ?? null
    );
  }, [tasks]);

  return (
    <>
      <NowIdentity>
        <Timer className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="text-micro shrink-0 font-semibold uppercase text-muted-foreground">
          Nothing running
        </span>
        {next ? (
          <span className="min-w-0 truncate text-sm text-muted-foreground">
            Up next: <span className="text-foreground">{next.title}</span>
          </span>
        ) : null}
      </NowIdentity>
      <div className="flex shrink-0 items-center gap-1">
        {onStartRest ? (
          <Tooltip content="Take a break" side="top">
            <IconButton
              icon={Coffee}
              label="Take a break"
              variant="ghost"
              size="sm"
              onClick={onStartRest}
            />
          </Tooltip>
        ) : null}
        {next ? (
          <Button size="sm" variant="primary" onClick={() => void startTask(next.id)}>
            <Play className="h-3.5 w-3.5" />
            Start
          </Button>
        ) : null}
      </div>
    </>
  );
}

/** A break in progress, minimized into the bar — the counterpart of `RestOverlay`. */
function RestNow({ onExpand }: { onExpand: () => void }) {
  const rest = useRestStore((state) => state.rest);
  const endRest = useRestStore((state) => state.endRest);
  const extendRest = useRestStore((state) => state.extendRest);
  const resumeTask = useTaskStore((state) => state.resumeTask);
  const interruptedTask = useTaskStore((state) =>
    rest?.resumeTaskId ? state.tasks.find((task) => task.id === rest.resumeTaskId) ?? null : null
  );
  const now = useTimerStore((state) => state.now);

  if (!rest) return null;

  const elapsed = getRestElapsedSeconds(rest, now);
  const remaining = Math.max(0, rest.plannedSeconds - elapsed);
  const done = remaining <= 0;
  const backLabel = rest.trigger === "auto" ? "Back to work" : "End rest";

  // High-intent exit: end the break AND restart the interrupted task's clock.
  const continueTask = async () => {
    const taskId = interruptedTask?.id;
    await endRest();
    if (taskId) await resumeTask(taskId);
  };

  return (
    <>
      <NowIdentity>
        <Coffee className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span className="text-micro shrink-0 font-semibold uppercase text-muted-foreground">
          Resting
        </span>
        <span className="shrink-0 font-mono text-sm tabular-nums text-foreground" role="timer" aria-label="Rest remaining">
          {formatTimerCompact(remaining)}
        </span>
        {interruptedTask ? (
          <span className="min-w-0 truncate text-sm text-muted-foreground">
            {done ? "Come back whenever you're ready." : `“${interruptedTask.title}” will be waiting.`}
          </span>
        ) : null}
      </NowIdentity>
      <div className="flex shrink-0 items-center gap-1">
        <AmbientControls align="end" />
        <Button size="sm" variant="secondary" onClick={() => extendRest(5)}>
          <Plus className="h-3.5 w-3.5" />5 min
        </Button>
        {interruptedTask ? (
          <Button size="sm" variant="primary" onClick={() => void continueTask()}>
            <Play className="h-3.5 w-3.5" />
            Continue
          </Button>
        ) : (
          <Button size="sm" variant="primary" onClick={() => void endRest()}>
            {backLabel}
          </Button>
        )}
        <Tooltip content="Full-screen rest" side="top">
          <IconButton
            icon={Maximize2}
            label="Expand rest to full screen"
            variant="ghost"
            size="sm"
            onClick={onExpand}
          />
        </Tooltip>
      </div>
    </>
  );
}
