import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Coffee, Maximize2, Pause, Play, RotateCcw, Timer } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRestStore } from "../../stores/restStore";
import { useTaskStore } from "../../stores/taskStore";
import { getLiveTaskSeconds, useTimerStore } from "../../stores/timerStore";
import {
  CELEBRATION_MS,
  CELEBRATION_MS_REDUCED,
  COMMIT_WHISPER_MS,
  settle
} from "../../utils/motion";
import { useSettingsStore } from "../../stores/settingsStore";
import { toDateKey } from "../../utils/date";
import { partitionTodayTasks } from "../../utils/taskGrouping";
import { focusAccentStyle } from "../ambient/accent";
import { AmbientControls } from "../ambient/AmbientControls";
import { AmbientScene } from "../ambient/AmbientScene";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { CategoryDot } from "../ui/CategoryDot";
import { Tooltip } from "../ui/Tooltip";
import { getClockLayout } from "./clocks/registry";
import { FocusButton } from "./FocusButton";
import { FocusCelebration } from "./FocusCelebration";
import { FocusClock } from "./FocusClock";
import { StopSessionDialog } from "./StopSessionDialog";

export function CurrentFocus({
  onExpand,
  celebrate = true
}: {
  onExpand?: () => void;
  /**
   * Whether this surface plays the end-of-session payoff.
   *
   * The shell's `NowBar` also watches a session end, and plays the celebration
   * full-screen because a 44px bar has no stage to put it on. Exactly one of
   * them may own that moment — two would overlap — so Today, which mounts this
   * stage *beside* the bar, hands the payoff to the bar and opts out here.
   */
  celebrate?: boolean;
} = {}) {
  const focusedTask = useTaskStore((state) => state.focusedTask);
  const activeEntry = useTaskStore((state) => state.activeEntry);
  const categories = useTaskStore((state) => state.categories);
  const closedTaskDurations = useTaskStore((state) => state.closedTaskDurations);
  const pauseActiveTask = useTaskStore((state) => state.pauseActiveTask);
  const resumeTask = useTaskStore((state) => state.resumeTask);
  const now = useTimerStore((state) => state.now);
  const sceneId = useSettingsStore((state) => state.settings.ambientScene);
  const clockStyle = useSettingsStore((state) => state.settings.focusClockStyle);
  const clockLayout = getClockLayout(clockStyle);
  const restEnabled = useSettingsStore((state) => state.settings.restEnabled);
  const startRest = useRestStore((state) => state.startRest);
  const maybeAutoRestAfter = useRestStore((state) => state.maybeAutoRestAfter);
  const reduce = useReducedMotion();
  const [stopOpen, setStopOpen] = useState(false);

  // The earned payoff: holds the finished session length while the celebration
  // plays, so it survives the store clearing the focused task on "done".
  const [celebration, setCelebration] = useState<{ seconds: number } | null>(null);
  // The calm bookend: a one-shot whisper when a *new* session begins.
  const [commit, setCommit] = useState<{ id: number; minutes: number | null } | null>(
    null
  );

  const isRunning = Boolean(
    focusedTask && activeEntry && activeEntry.task_id === focusedTask.id
  );
  const elapsedSeconds = focusedTask
    ? getLiveTaskSeconds(focusedTask.id, activeEntry, closedTaskDurations, now)
    : 0;
  const estimateSeconds = (focusedTask?.estimated_minutes ?? 0) * 60;
  const hasEstimate = estimateSeconds > 0;
  const progress = hasEstimate ? (elapsedSeconds / estimateSeconds) * 100 : 0;
  const overrun = hasEstimate && elapsedSeconds > estimateSeconds;

  // Read the live elapsed without making effects depend on every tick.
  const elapsedRef = useRef(0);
  elapsedRef.current = elapsedSeconds;

  // Commit moment — fires when focus moves to a *new* task that's running.
  // `undefined` on first mount means an already-running session (e.g. app
  // reopened) does not replay the whisper. Switching tasks counts as a new
  // commit; resuming from pause (same id) does not.
  const prevFocusIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const prev = prevFocusIdRef.current;
    const curId = focusedTask?.id ?? null;
    if (prev !== undefined && curId && curId !== prev && isRunning) {
      setCommit({ id: Date.now(), minutes: focusedTask?.estimated_minutes ?? null });
    }
    prevFocusIdRef.current = curId;
  }, [focusedTask?.id, focusedTask?.estimated_minutes, isRunning]);

  useEffect(() => {
    if (!commit) return;
    const timer = setTimeout(() => setCommit(null), COMMIT_WHISPER_MS);
    return () => clearTimeout(timer);
  }, [commit]);

  useEffect(() => {
    if (!celebration) return;
    const timer = setTimeout(
      () => setCelebration(null),
      reduce ? CELEBRATION_MS_REDUCED : CELEBRATION_MS
    );
    return () => clearTimeout(timer);
  }, [celebration, reduce]);

  if (!focusedTask && !celebration) {
    return (
      <IdleStage
        onStartRest={restEnabled ? () => void startRest() : undefined}
      />
    );
  }

  const category = focusedTask
    ? categories.find((item) => item.id === focusedTask.category_id)
    : undefined;
  const pct = Math.round(Math.min(progress, 100));
  const commitMinutes = commit?.minutes ?? null;

  return (
    // Frameless: the Today Focus pane supplies the card chrome, so the stage
    // and its ambient scene run edge-to-edge inside it.
    // The floor is the stage's own content (title band + orb + control shelf),
    // and it has to stay under the shortest row the canvas can hand us — at the
    // window's 640px minimum height that row is ~434px, and anything taller was
    // clipped by this card's `overflow-hidden`, taking Pause/Done with it.
    <div
      className="relative flex h-full min-h-[420px] flex-col overflow-hidden"
      style={focusAccentStyle(sceneId)}
    >
      {focusedTask ? (
        <>
      {/* Header band — a wash in the active scene's accent so the title block
          reads as the same surface as the stage below it. */}
      <div className="bg-gradient-to-b from-[hsl(var(--focus-accent)/0.10)] to-transparent px-6 pt-5 pb-4">
        <div className="flex items-center gap-2">
          <span className="relative flex h-2 w-2">
            {isRunning ? (
              <span
                className={`absolute inline-flex h-full w-full rounded-full opacity-75 motion-safe:animate-ping ${
                  overrun ? "bg-warning" : "bg-[hsl(var(--focus-accent))]"
                }`}
              />
            ) : null}
            <span
              className={`relative inline-flex h-2 w-2 rounded-full ${
                isRunning
                  ? overrun
                    ? "bg-warning"
                    : "bg-[hsl(var(--focus-accent))]"
                  : "bg-muted-foreground/40"
              }`}
            />
          </span>
          {/* Status, not a title — the pane header already says "Focus". */}
          <span className="text-micro font-semibold uppercase text-muted-foreground">
            {isRunning ? "In session" : "Paused"}
          </span>
          <div className="ml-auto -my-1 -mr-1.5 flex items-center gap-0.5">
            <AmbientControls align="end" />
            {onExpand ? (
              <Tooltip content="Full-screen focus" side="top">
                <button
                  type="button"
                  onClick={onExpand}
                  aria-label="Expand focus to full screen"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground outline-none transition-colors duration-fast hover:bg-surface-2 hover:text-foreground"
                >
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </Tooltip>
            ) : null}
          </div>
        </div>
        <h2 className="mt-2.5 truncate text-lg font-semibold leading-snug tracking-tight text-foreground">
          {focusedTask.title}
        </h2>
        <div className="mt-2">
          <Badge variant="neutral">
            <CategoryDot color={category?.color} />
            {category?.name ?? "Inbox"}
          </Badge>
        </div>
      </div>

      {/*
        Focus stage — a self-contained canvas that grows to fill the card.
        The absolutely-positioned background layer below is the slot for future
        ambient scenes (rain, fire, white-noise visuals): drop a <video>/<canvas>
        in there and the orb + timer keep floating on top. Add a scrim there too
        if the scene is busy, so the digits stay legible.
      */}
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-4 py-6">
        {/* ── Ambient background layer (replaceable) ── */}
        <div aria-hidden className="pointer-events-none absolute inset-0">
          {/* Procedural scene (rain/fire/river); renders nothing when "none" */}
          <AmbientScene />
          {/* Soft base wash — tinted to the scene accent */}
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(120% 90% at 50% 42%, hsl(var(--focus-accent) / 0.06), transparent 72%)"
            }}
          />
          {/* Breathing aura behind the orb */}
          <div
            className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl ${
              isRunning ? "motion-safe:animate-[breathe_6s_ease-in-out_infinite]" : ""
            } ${
              overrun
                ? "bg-warning/15"
                : isRunning
                  ? "bg-[hsl(var(--focus-accent)/0.16)]"
                  : "bg-muted-foreground/10"
            }`}
            style={{ width: "clamp(220px, 78%, 360px)", aspectRatio: "1" }}
          />
          {/* Commit ignite — a one-shot glow when a new session begins */}
          <AnimatePresence>
            {commit && !reduce ? (
              <motion.div
                key={commit.id}
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[hsl(var(--focus-accent)/0.24)] blur-3xl"
                style={{ width: "clamp(220px, 80%, 380px)", aspectRatio: "1" }}
                initial={{ opacity: 0, scale: 0.7 }}
                animate={{ opacity: [0, 0.32, 0.16], scale: 1 }}
                exit={{ opacity: 0 }}
                transition={settle}
              />
            ) : null}
          </AnimatePresence>
        </div>

        {/* ── Focus clock: circular faces get a square orb; the typographic
            face gets the pane's width so its digits can lead. `max-h-full` is
            what keeps the orb honest on a short stage: the face is a 0–100
            viewBox, so a flattened box draws a smaller circle, while without
            the cap the square kept its width and had its top and bottom arcs
            sliced off by the stage's `overflow-hidden`. ── */}
        <div
          className={clockLayout === "orb" ? "relative aspect-square max-h-full" : "relative"}
          style={
            clockLayout === "orb"
              ? { width: "clamp(184px, 64%, 256px)", containerType: "inline-size" }
              : { width: "min(88%, 340px)", containerType: "inline-size" }
          }
          role="progressbar"
          aria-valuenow={hasEstimate ? pct : undefined}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Focus progress"
        >
          <FocusClock
            clock={clockStyle}
            elapsedSeconds={elapsedSeconds}
            estimateSeconds={estimateSeconds}
            hasEstimate={hasEstimate}
            progress={progress}
            overrun={overrun}
            isRunning={isRunning}
            reduce={Boolean(reduce)}
          />
        </div>

        {/* Commit whisper — fades in and out, never holds layout */}
        <AnimatePresence>
          {commit ? (
            /* Italic 12px muted over a lit ambient scene disappeared —
               especially in dark mode. Its own quiet chip guarantees it reads
               against rain, fire, or nothing at all. */
            <motion.p
              key={commit.id}
              className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 rounded-full bg-[hsl(var(--surface)/0.82)] px-3 py-1 text-sm text-foreground/80 shadow-xs ring-1 ring-inset ring-border/60 backdrop-blur-sm"
              initial={{ opacity: 0, y: reduce ? 0 : 6 }}
              animate={{ opacity: [0, 1, 1, 0], y: 0 }}
              transition={{
                duration: COMMIT_WHISPER_MS / 1000,
                times: [0, 0.18, 0.8, 1],
                ease: "easeOut"
              }}
            >
              {commitMinutes
                ? `The next ${commitMinutes} minutes are yours.`
                : "This block is yours."}
            </motion.p>
          ) : null}
        </AnimatePresence>
      </div>

      {/* Controls — a frosted shelf that blends down out of the stage rather
          than a hard opaque footer, so the scene's glow carries through.
          Composition: one square utility, then two equal pills. `basis-0`
          makes Pause and Done exactly the same width whatever their labels
          say, which is what the old three-different-widths row lacked. */}
      <div className="focus-controls flex items-center gap-2 border-t border-[hsl(var(--focus-accent)/0.12)] bg-gradient-to-t from-[hsl(var(--surface)/0.9)] via-[hsl(var(--surface)/0.55)] to-transparent px-3.5 py-3.5 backdrop-blur-sm">
        {restEnabled ? (
          // Leads the row as a utility rather than splitting the primary pair.
          <Tooltip content="Take a break" side="top">
            <FocusButton
              type="button"
              variant="glass"
              className="h-10 w-10 shrink-0 px-0"
              aria-label="Take a break"
              onClick={() => void startRest()}
            >
              <Coffee className="h-4 w-4 shrink-0" aria-hidden="true" />
            </FocusButton>
          </Tooltip>
        ) : null}
        {isRunning ? (
          <FocusButton
            type="button"
            variant="glass"
            className="min-w-0 flex-1 basis-0 px-3"
            aria-label="Pause"
            onClick={() => void pauseActiveTask()}
          >
            <Pause className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="focus-control-label truncate">Pause</span>
          </FocusButton>
        ) : (
          <FocusButton
            type="button"
            variant="accent"
            className="min-w-0 flex-1 basis-0 px-3"
            aria-label="Resume"
            onClick={() => void resumeTask(focusedTask.id)}
          >
            <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="focus-control-label truncate">Resume</span>
          </FocusButton>
        )}
        <FocusButton
          type="button"
          variant={isRunning ? "accent" : "glass"}
          className="min-w-0 flex-1 basis-0 px-3"
          aria-label="Done"
          onClick={() => setStopOpen(true)}
        >
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="focus-control-label truncate">Done</span>
        </FocusButton>
      </div>
        </>
      ) : null}

      {/* Earned payoff — sits over the stage and lingers after focus clears */}
      <AnimatePresence>
        {celebration ? <FocusCelebration seconds={celebration.seconds} /> : null}
      </AnimatePresence>

      <StopSessionDialog
        open={stopOpen}
        onOpenChange={setStopOpen}
        getElapsedSeconds={() => elapsedRef.current}
        onDone={(seconds) => {
          if (celebrate) setCelebration({ seconds });
          maybeAutoRestAfter(seconds);
        }}
      />
    </div>
  );
}

/**
 * The Focus pane with nothing running.
 *
 * This slot is the largest single surface on the page, and a small centered
 * "nothing here" left it dead. The product's whole claim is "plan the day, run
 * one focus" — so the idle stage *is* the runway: today's next few tasks, each
 * one click from becoming the running session.
 */
function IdleStage({ onStartRest }: { onStartRest?: () => void }) {
  const tasks = useTaskStore((state) => state.tasks);
  const categories = useTaskStore((state) => state.categories);
  const startTask = useTaskStore((state) => state.startTask);

  const upNext = useMemo(() => {
    const { overdue, today } = partitionTodayTasks(tasks, toDateKey());
    return [...overdue, ...today]
      .filter((task) => task.status !== "done" && task.status !== "dropped")
      .slice(0, 3);
  }, [tasks]);

  return (
    <div className="flex h-full min-h-[420px] flex-col items-center justify-center gap-6 px-6 py-8">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground ring-1 ring-inset ring-primary/15">
          <Timer className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <h2 className="mt-1 text-lg font-semibold tracking-tight text-foreground">
          Nothing running
        </h2>
        <p className="max-w-[32ch] text-sm leading-relaxed text-muted-foreground">
          {upNext.length > 0
            ? "Pick one thing and give it a real block of time."
            : "Add a task to the left, then start it here."}
        </p>
      </div>

      {upNext.length > 0 ? (
        <div className="w-full max-w-sm">
          <div className="mb-2 text-micro font-semibold uppercase text-muted-foreground">
            Up next
          </div>
          <ul className="grid gap-1.5">
            {upNext.map((task) => {
              const category = categories.find((item) => item.id === task.category_id);
              return (
                <li key={task.id}>
                  <button
                    type="button"
                    onClick={() => void startTask(task.id)}
                    aria-label={`Start ${task.title}`}
                    className="group flex w-full items-center gap-2.5 rounded-lg border border-border bg-surface px-3 py-2 text-left outline-none transition-colors duration-fast hover:border-border-strong hover:bg-surface-2"
                  >
                    <CategoryDot color={category?.color} />
                    <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                      {task.title}
                    </span>
                    {task.estimated_minutes ? (
                      <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                        {task.estimated_minutes}m
                      </span>
                    ) : null}
                    <Play
                      className="h-3.5 w-3.5 shrink-0 text-subtle transition-colors duration-fast group-hover:text-primary"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {onStartRest ? (
        <Button type="button" variant="ghost" size="sm" onClick={onStartRest}>
          <Coffee className="h-3.5 w-3.5" aria-hidden="true" />
          Take a break
        </Button>
      ) : null}
    </div>
  );
}
