import { addDays } from "date-fns";
import {
  CalendarClock,
  CalendarPlus,
  CalendarX,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Inbox,
  MoreHorizontal,
  Pencil,
  Play,
  RotateCcw,
  Trash2,
  X
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { validateTaskSchedule } from "../../services/scheduleConflictService";
import { useTaskStore } from "../../stores/taskStore";
import { getLiveTaskSeconds, useTimerStore } from "../../stores/timerStore";
import { useUiStore } from "../../stores/uiStore";
import type { Task, TaskPriority } from "../../types";
import { formatDateLabel, toDateKey } from "../../utils/date";
import { formatDurationCompact, parseEstimateMinutes } from "../../utils/duration";
import { isTaskOverdue } from "../../utils/taskGrouping";
import { useTaskHighlight } from "../../hooks/useTaskHighlight";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { surfaceCard } from "../ui/Card";
import { CategoryDot } from "../ui/CategoryDot";
import { Field, Input } from "../ui/Field";
import { IconButton } from "../ui/IconButton";
import { Menu, MenuItem, MenuSeparator } from "../ui/Menu";
import { SelectMenu, type SelectOption } from "../ui/SelectMenu";
import { TimeField } from "../ui/TimeField";
import { cn } from "../../utils/cn";
import { PRIORITY_LABEL } from "../../utils/taskLabels";
import { resolveCategoryColor } from "../../utils/category";
import { StopSessionDialog } from "./StopSessionDialog";

// ── Status badge mapping ──────────────────────────────────────────────────────

type BadgeVariant = "neutral" | "primary" | "success" | "warning" | "danger";

const statusVariant: Record<Task["status"], BadgeVariant> = {
  todo: "neutral",
  doing: "primary",
  paused: "warning",
  done: "success",
  dropped: "danger"
};

const statusLabel: Record<Task["status"], string> = {
  todo: "To do",
  doing: "In progress",
  paused: "Paused",
  done: "Done",
  dropped: "Dropped"
};

// A card only badges its status when the status is news. "To do" is the
// default and says nothing, and "In progress" repeats what the disabled
// "Running" button and the live elapsed count already say — two labels for one
// fact is what made the card feel cluttered.
const BADGED_STATUSES = new Set<Task["status"]>(["paused", "done", "dropped"]);

const PRIORITY_OPTIONS: SelectOption<TaskPriority>[] = [
  { value: "high", label: PRIORITY_LABEL.high },
  { value: "medium", label: PRIORITY_LABEL.medium },
  { value: "low", label: PRIORITY_LABEL.low }
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function timeToSortOrder(time: string): number {
  const [hours = "0", minutes = "0"] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
}

function minimumEstimateMinutes(elapsedSeconds: number): number {
  return Math.max(1, Math.ceil(elapsedSeconds / 60));
}

// ── TaskCard ──────────────────────────────────────────────────────────────────

/**
 * `preview`: this card is a **projection** of a pending agent proposal, not a
 * stored row (see `pendingOverlay.ts`, invariant 10). It renders the task as it
 * *would* look and drops every control, because none of it exists yet — the
 * only actions a ghost row offers are Apply and Dismiss, which its wrapper owns.
 */
export function TaskCard({ task, preview = false }: { task: Task; preview?: boolean }) {
  const categories = useTaskStore((state) => state.categories);
  const tasks = useTaskStore((state) => state.allTasks);
  const activeEntry = useTaskStore((state) => state.activeEntry);
  const closedTaskDurations = useTaskStore((state) => state.closedTaskDurations);
  const startTask = useTaskStore((state) => state.startTask);
  const dropTask = useTaskStore((state) => state.dropTask);
  const rescheduleTask = useTaskStore((state) => state.rescheduleTask);
  const moveTaskToBacklog = useTaskStore((state) => state.moveTaskToBacklog);
  const skipPlannedTask = useTaskStore((state) => state.skipPlannedTask);
  const deleteTask = useTaskStore((state) => state.deleteTask);
  const updateTask = useTaskStore((state) => state.updateTask);
  const confirm = useUiStore((state) => state.confirm);
  const now = useTimerStore((state) => state.now);

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(task.title);
  const [estimate, setEstimate] = useState(task.estimated_minutes?.toString() ?? "");
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [categoryId, setCategoryId] = useState(task.category_id ?? "inbox");
  const [plannedStart, setPlannedStart] = useState(task.planned_start_time ?? "");
  const [plannedEnd, setPlannedEnd] = useState(task.planned_end_time ?? "");
  const [stopOpen, setStopOpen] = useState(false);
  const { ref: highlightRef, highlighted } = useTaskHighlight<HTMLDivElement>(task.id);

  const category = categories.find((item) => item.id === task.category_id);
  const categoryColor = resolveCategoryColor(category?.color);
  const elapsedSeconds = getLiveTaskSeconds(task.id, activeEntry, closedTaskDurations, now);
  const estimateSeconds = (task.estimated_minutes ?? 0) * 60;
  const parsedEstimate = parseEstimateMinutes(estimate);
  const minimumEstimate = minimumEstimateMinutes(elapsedSeconds);
  const estimateTooSmall = parsedEstimate !== null && parsedEstimate < minimumEstimate;
  const isTodayPlanTask = Boolean(task.template_id && task.due_date === toDateKey());
  const overdue = isTaskOverdue(task, toDateKey());
  const plannedTime = task.planned_end_time
    ? `${task.planned_start_time}–${task.planned_end_time}`
    : task.planned_start_time;
  const validation = useMemo(
    () =>
      isTodayPlanTask
        ? validateTaskSchedule(
            {
              ...task,
              planned_start_time: plannedStart,
              planned_end_time: plannedEnd || null,
              estimated_minutes: parseEstimateMinutes(estimate)
            },
            tasks,
            task.id
          )
        : { ok: true as const },
    [estimate, isTodayPlanTask, plannedEnd, plannedStart, task, tasks]
  );

  // Seed the edit form from the task on demand (entering edit mode) rather
  // than on every task change: an external update (assistant, rollover) while
  // the user is typing must not clobber their in-progress edits.
  function seedEditForm() {
    setTitle(task.title);
    setEstimate(task.estimated_minutes?.toString() ?? "");
    setPriority(task.priority);
    setCategoryId(task.category_id ?? "inbox");
    setPlannedStart(task.planned_start_time ?? "");
    setPlannedEnd(task.planned_end_time ?? "");
  }

  function startEditing() {
    seedEditForm();
    setEditing(true);
  }

  // Defensive: if this mounted card is ever re-pointed at a different task,
  // abandon any stale edit state.
  useEffect(() => {
    setEditing(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);

  // ── Handlers (logic unchanged) ────────────────────────────────────────────

  async function handleStart() {
    // Starting a task auto-pauses whatever is currently running.
    await startTask(task.id);
  }

  function handleDone() {
    setStopOpen(true);
  }

  async function saveEdit() {
    const result = await updateTask(task.id, {
      title,
      estimated_minutes: parseEstimateMinutes(estimate),
      priority,
      category_id: categoryId || "inbox",
      ...(isTodayPlanTask
        ? {
            planned_start_time: plannedStart,
            planned_end_time: plannedEnd || null,
            sort_order: timeToSortOrder(plannedStart)
          }
        : {})
    });
    if (!result.ok) return;
    setEditing(false);
  }

  async function handleDelete() {
    const confirmed = await confirm({
      title: "Delete task",
      message:
        elapsedSeconds > 0
          ? "Permanently delete this task? Its recorded time will be kept in your history."
          : "Permanently delete this task?",
      confirmLabel: "Delete",
      danger: true
    });
    if (confirmed) await deleteTask(task.id);
  }

  async function handleMoveToBacklog() {
    const message =
      task.status === "doing"
        ? "Move this active task to backlog? The current timer will stop."
        : "Move this task back to backlog?";
    if (
      await confirm({ title: "Move to backlog", message, confirmLabel: "Move" })
    ) {
      await moveTaskToBacklog(task.id);
    }
  }

  async function handleReschedule(days: number) {
    const targetDate = toDateKey(addDays(new Date(), days));
    const label = days === 1 ? "tomorrow" : "next week";
    const message =
      task.status === "doing"
        ? `Move this active task to ${label}? The current timer will stop.`
        : `Move this task to ${label}?`;
    if (
      await confirm({
        title: `Move to ${label}`,
        message,
        confirmLabel: "Move"
      })
    ) {
      await rescheduleTask(task.id, targetDate);
    }
  }

  // ── Edit view ─────────────────────────────────────────────────────────────

  if (editing) {
    const canSave =
      Boolean(title.trim()) &&
      !estimateTooSmall &&
      !(isTodayPlanTask && (!plannedStart || !validation.ok));

    // An inline editor is a form in everything but markup, so it answers the
    // keys people already press in one: Enter commits, Escape backs out. Both
    // live on the text fields rather than the card — inside the category or
    // time popovers, Escape belongs to the popover.
    const onFieldKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") {
        event.preventDefault();
        if (canSave) void saveEdit();
      } else if (event.key === "Escape") {
        event.preventDefault();
        setEditing(false);
      }
    };

    return (
      <div className={cn(surfaceCard, "p-4 motion-safe:animate-fade-in")}>
        <div className="grid gap-3">
          <Field label="Title">
            <Input
              value={title}
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
              onKeyDown={onFieldKeyDown}
              onChange={(event) => setTitle(event.target.value)}
            />
          </Field>
          <Field label="Category">
            <SelectMenu
              label="Category"
              value={categoryId}
              onChange={setCategoryId}
              options={categories.map((item) => ({
                value: item.id,
                label: item.name,
                adornment: <CategoryDot color={item.color} />
              }))}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Estimate (min)">
              <Input
                type="number"
                min={minimumEstimate}
                value={estimate}
                onKeyDown={onFieldKeyDown}
                onChange={(event) => setEstimate(event.target.value)}
              />
            </Field>
            <Field label="Priority">
              <SelectMenu
                label="Priority"
                value={priority}
                onChange={setPriority}
                options={PRIORITY_OPTIONS}
              />
            </Field>
          </div>
          {isTodayPlanTask ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Today start">
                <TimeField
                  label="Today start"
                  value={plannedStart}
                  onChange={setPlannedStart}
                  className="w-full"
                />
              </Field>
              <Field label="Today end">
                <TimeField
                  label="Today end"
                  value={plannedEnd}
                  onChange={setPlannedEnd}
                  className="w-full"
                  clearable
                />
              </Field>
            </div>
          ) : null}
          {!validation.ok ? (
            <div className="rounded-lg border border-destructive/30 bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">
              {validation.message}
            </div>
          ) : null}
          {estimateTooSmall ? (
            <div className="rounded-lg border border-destructive/30 bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">
              Estimate cannot be less than time already spent (
              {formatDurationCompact(elapsedSeconds)}).
            </div>
          ) : null}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={saveEdit} disabled={!canSave}>
              Save
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ── Default view ──────────────────────────────────────────────────────────

  const isActive = task.status === "doing";

  return (
    <>
      <div
        ref={highlightRef}
        className={cn(
          surfaceCard,
          "group relative overflow-hidden p-3.5 pl-4",
          // Border + shadow only. Lifting the card on hover moves text under
          // the cursor, and a list of them ripples as the pointer crosses it.
          "transition-[box-shadow,border-color] duration-fast hover:border-border-strong hover:shadow-md",
          isActive && "border-primary/40 ring-1 ring-inset ring-primary/10",
          highlighted && "border-primary ring-2 ring-primary/60"
        )}
      >
      {/* Category accent rail */}
      <span
        className="absolute inset-y-0 left-0 w-1"
        style={{ backgroundColor: categoryColor }}
        aria-hidden="true"
      />

      {/* Progress strip — elapsed vs. estimate as a hairline along the card's
          bottom edge, so effort is visible without opening the task. */}
      {estimateSeconds > 0 && elapsedSeconds > 0 ? (
        <span
          className="absolute bottom-0 left-1 right-0 h-[3px] overflow-hidden bg-muted/50"
          aria-hidden="true"
        >
          <span
            className={cn(
              "absolute inset-y-0 left-0 rounded-r-full",
              elapsedSeconds > estimateSeconds
                ? "bg-warning"
                : "yolo-brand-gradient bg-primary"
            )}
            style={{
              width: `${Math.min(100, (elapsedSeconds / estimateSeconds) * 100)}%`
            }}
          />
        </span>
      ) : null}

      {/* Header row. Wraps rather than overflows: on a narrow pane the status
          badges drop to their own line instead of being squeezed against a
          non-shrinking title and clipped by the card's overflow-hidden. */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-foreground">
            {task.title}
          </h3>
          {/* Meta info row */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
            {overdue && task.due_date ? (
              <span className="inline-flex items-center gap-1 font-semibold text-warning-soft-foreground">
                <CalendarClock className="h-3 w-3" />
                Due {formatDateLabel(task.due_date)}
              </span>
            ) : null}
            {plannedTime ? (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="h-3 w-3" />
                {plannedTime}
              </span>
            ) : null}
            <span className="inline-flex items-center gap-1.5">
              <CategoryDot color={category?.color} />
              {category?.name ?? "Inbox"}
            </span>
            {task.priority !== "medium" ? (
              <span className="inline-flex items-center gap-1 font-medium text-foreground/70">
                {task.priority === "high" ? (
                  <ChevronUp className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3 w-3" aria-hidden="true" />
                )}
                {PRIORITY_LABEL[task.priority]}
              </span>
            ) : null}
            {elapsedSeconds > 0 || estimateSeconds > 0 ? (
              <span className="font-medium tabular-nums text-foreground/70">
                {formatDurationCompact(elapsedSeconds)}
                {estimateSeconds > 0
                  ? ` / ${formatDurationCompact(estimateSeconds)}`
                  : ""}
              </span>
            ) : task.estimated_minutes ? (
              <span className="tabular-nums">{task.estimated_minutes} min</span>
            ) : null}
          </div>
        </div>

        {/* Status badges — right-aligned, even when wrapped alone onto their
            own line by ml-auto pushing them to the row's end. */}
        {!validation.ok || BADGED_STATUSES.has(task.status) ? (
          <div className="ml-auto flex shrink-0 flex-col items-end gap-1.5">
            {!validation.ok ? <Badge variant="danger" dot>Conflict</Badge> : null}
            {BADGED_STATUSES.has(task.status) ? (
              <Badge variant={statusVariant[task.status]} dot>
                {statusLabel[task.status]}
              </Badge>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Action row. Text labels are kept whenever there's room: the action
          buttons wrap to a second line before their labels are dropped, so the
          menu is never clipped. Labels only collapse to icon-only below ~12rem
          of pane width, where even a wrapped layout would get too tall. */}
      {preview ? null : (
      <div className="mt-3.5 flex items-start gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {task.status === "paused" ? (
            <Button
              type="button"
              size="sm"
              onClick={handleStart}
              aria-label="Resume"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden @[12rem]:inline">Resume</span>
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant={isActive ? "soft" : "primary"}
              onClick={handleStart}
              disabled={isActive}
              aria-label={isActive ? "Running" : "Start"}
            >
              <Play className="h-3.5 w-3.5" />
              <span className="hidden @[12rem]:inline">
                {isActive ? "Running" : "Start"}
              </span>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={handleDone}
            aria-label="Done"
          >
            <Check className="h-3.5 w-3.5" />
            <span className="hidden @[12rem]:inline">Done</span>
          </Button>
        </div>

        <div className="ml-auto shrink-0">
          <Menu
            align="end"
            trigger={
              <IconButton
                icon={MoreHorizontal}
                label="More task actions"
                variant="secondary"
                size="sm"
              />
            }
          >
            <MenuItem icon={Pencil} onSelect={startEditing}>
              Edit
            </MenuItem>
            <MenuItem
              icon={CalendarPlus}
              onSelect={() => void handleReschedule(1)}
            >
              Move to tomorrow
            </MenuItem>
            <MenuItem
              icon={CalendarClock}
              onSelect={() => void handleReschedule(7)}
            >
              Move to next week
            </MenuItem>
            {isTodayPlanTask ? (
              <MenuItem
                icon={CalendarX}
                onSelect={() =>
                  void (async () => {
                    if (
                      await confirm({
                        title: "Skip today",
                        message: "Skip this planned task for today?",
                        confirmLabel: "Skip"
                      })
                    ) {
                      await skipPlannedTask(task.id);
                    }
                  })()
                }
              >
                Skip today
              </MenuItem>
            ) : null}
            <MenuItem icon={Inbox} onSelect={() => void handleMoveToBacklog()}>
              Move to backlog
            </MenuItem>
            <MenuSeparator />
            <MenuItem
              icon={X}
              danger
              onSelect={() =>
                void (async () => {
                  if (
                    await confirm({
                      title: "Drop task",
                      message:
                        "Drop this task? It will be marked as abandoned and kept in your history.",
                      confirmLabel: "Drop",
                      danger: true
                    })
                  ) {
                    await dropTask(task.id);
                  }
                })()
              }
            >
              Drop
            </MenuItem>
            <MenuItem icon={Trash2} danger onSelect={() => void handleDelete()}>
              Delete
            </MenuItem>
          </Menu>
        </div>
      </div>
      )}
      </div>
      {preview ? null : (
        <StopSessionDialog
          open={stopOpen}
          onOpenChange={setStopOpen}
          taskId={task.id}
          getElapsedSeconds={() => elapsedSeconds}
          hasSession={elapsedSeconds > 0 || task.status !== "todo"}
        />
      )}
    </>
  );
}
