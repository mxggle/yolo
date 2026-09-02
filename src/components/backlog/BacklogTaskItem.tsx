import { addDays } from "date-fns";
import {
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  Hourglass,
  Inbox,
  MoreHorizontal,
  Pencil,
  Play,
  Trash2,
  X
} from "lucide-react";
import { useState } from "react";
import { useTaskHighlight } from "../../hooks/useTaskHighlight";
import { useSettingsStore } from "../../stores/settingsStore";
import { useTaskStore } from "../../stores/taskStore";
import { useUiStore } from "../../stores/uiStore";
import type { Task, TaskPriority } from "../../types";
import {
  BACKLOG_AGING_DAYS,
  BACKLOG_STALE_DAYS,
  backlogAgeDays,
  type BacklogViewMode
} from "../../utils/backlogView";
import { resolveCategoryColor } from "../../utils/category";
import { cn } from "../../utils/cn";
import { PRIORITY_LABEL, PRIORITY_ORDER } from "../../utils/taskLabels";
import { formatDateLabel, toDateKey } from "../../utils/date";
import { formatDurationCompact, parseEstimateMinutes } from "../../utils/duration";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { CategoryDot } from "../ui/CategoryDot";
import { DateField } from "../ui/DateField";
import { Field, Input } from "../ui/Field";
import { IconButton } from "../ui/IconButton";
import { Menu, MenuItem, MenuSeparator } from "../ui/Menu";
import { SelectMenu } from "../ui/SelectMenu";

export const priorityBadge: Record<
  TaskPriority,
  "neutral" | "primary" | "warning"
> = {
  low: "neutral",
  medium: "primary",
  high: "warning"
};

/** Shared schedule/edit/delete handlers for a backlog task. */
export function useBacklogTaskActions(task: Task) {
  const updateTask = useTaskStore((state) => state.updateTask);
  const deleteTask = useTaskStore((state) => state.deleteTask);
  const startTask = useTaskStore((state) => state.startTask);
  const confirm = useUiStore((state) => state.confirm);

  return {
    moveToToday: () => updateTask(task.id, { due_date: toDateKey() }),
    moveToTomorrow: () =>
      updateTask(task.id, { due_date: toDateKey(addDays(new Date(), 1)) }),
    moveToNextWeek: () =>
      updateTask(task.id, { due_date: toDateKey(addDays(new Date(), 7)) }),
    moveToBacklog: () => updateTask(task.id, { due_date: null }),
    startToday: async () => {
      const result = await updateTask(task.id, { due_date: toDateKey() });
      if (!result.ok) return;
      // Starting a task auto-pauses whatever is currently running.
      await startTask(task.id);
    },
    remove: async () => {
      if (
        await confirm({
          title: "Delete task",
          message: "Permanently delete this backlog task?",
          confirmLabel: "Delete",
          danger: true
        })
      ) {
        await deleteTask(task.id);
      }
    }
  };
}

export function BacklogTaskItem({
  task,
  view
}: {
  task: Task;
  view: BacklogViewMode;
}) {
  const [editing, setEditing] = useState(false);

  if (editing) {
    return (
      <BacklogTaskEditor
        task={task}
        framed={view === "cards" || view === "board"}
        stacked={view === "board"}
        onClose={() => setEditing(false)}
      />
    );
  }

  switch (view) {
    case "cards":
      return <BacklogTaskCard task={task} onEdit={() => setEditing(true)} />;
    case "board":
      return <BacklogBoardCard task={task} onEdit={() => setEditing(true)} />;
    default:
      return <BacklogTaskRow task={task} onEdit={() => setEditing(true)} />;
  }
}

/**
 * How long an unscheduled task has been waiting. A bare "⧗ 14d" is a riddle,
 * so the unit is spelled out — this is the one number on the row whose meaning
 * isn't obvious from its neighbours.
 */
function AgeHint({ task }: { task: Task }) {
  const age = backlogAgeDays(task);
  if (task.due_date || age < BACKLOG_AGING_DAYS) return null;
  const stale = age >= BACKLOG_STALE_DAYS;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1",
        stale ? "font-medium text-warning" : "text-subtle"
      )}
    >
      <Hourglass className="h-3 w-3" aria-hidden="true" />
      <span className="tabular-nums">{age}d</span> waiting
    </span>
  );
}

function TaskMeta({ task }: { task: Task }) {
  const categories = useTaskStore((state) => state.categories);
  const category = categories.find((item) => item.id === task.category_id);

  return (
    <>
      {task.due_date ? (
        <span className="inline-flex items-center gap-1 font-medium text-foreground/70">
          <CalendarDays className="h-3 w-3" />
          {formatDateLabel(task.due_date)}
        </span>
      ) : null}
      <span className="inline-flex items-center gap-1.5">
        <CategoryDot color={category?.color} />
        {category?.name ?? "Inbox"}
      </span>
      <Badge variant={priorityBadge[task.priority]} dot>
        {PRIORITY_LABEL[task.priority]}
      </Badge>
      {task.estimated_minutes ? (
        <span className="tabular-nums">
          {formatDurationCompact(task.estimated_minutes * 60)}
        </span>
      ) : null}
      <AgeHint task={task} />
    </>
  );
}

export function ScheduleMenuItems({
  task,
  onEdit
}: {
  task: Task;
  onEdit: () => void;
}) {
  const actions = useBacklogTaskActions(task);

  return (
    <>
      <MenuItem icon={CalendarCheck} onSelect={() => void actions.moveToToday()}>
        Move to today
      </MenuItem>
      {!task.due_date ? (
        <>
          <MenuItem
            icon={CalendarPlus}
            onSelect={() => void actions.moveToTomorrow()}
          >
            Tomorrow
          </MenuItem>
          <MenuItem
            icon={CalendarClock}
            onSelect={() => void actions.moveToNextWeek()}
          >
            Next week
          </MenuItem>
        </>
      ) : (
        <MenuItem icon={Inbox} onSelect={() => void actions.moveToBacklog()}>
          Move to backlog
        </MenuItem>
      )}
      <MenuItem icon={Play} onSelect={() => void actions.startToday()}>
        Start now
      </MenuItem>
      <MenuSeparator />
      <MenuItem icon={Pencil} onSelect={onEdit}>
        Edit
      </MenuItem>
      <MenuItem icon={Trash2} danger onSelect={() => void actions.remove()}>
        Delete
      </MenuItem>
    </>
  );
}

/** Comfortable card presentation with inline quick actions. */
function BacklogTaskCard({ task, onEdit }: { task: Task; onEdit: () => void }) {
  const categories = useTaskStore((state) => state.categories);
  const actions = useBacklogTaskActions(task);
  const category = categories.find((item) => item.id === task.category_id);
  const categoryColor = resolveCategoryColor(category?.color);
  const { ref: highlightRef, highlighted } = useTaskHighlight<HTMLDivElement>(task.id);

  return (
    <div
      ref={highlightRef}
      className={cn(
        "group relative overflow-hidden rounded-xl border border-border bg-surface p-4 pl-5 shadow-card transition-[box-shadow,border-color,transform] duration-fast hover:-translate-y-0.5 hover:border-border-strong hover:shadow-md",
        highlighted && "border-primary ring-2 ring-primary/60"
      )}
    >
      <span
        className="absolute inset-y-0 left-0 w-1"
        style={{ backgroundColor: categoryColor }}
        aria-hidden="true"
      />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-foreground">
            {task.title}
          </h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
            <TaskMeta task={task} />
          </div>
        </div>

        {/* Actions are revealed by hover or by tabbing into them, never
            standing. Four live buttons on every row is what made this list
            unreadable — the scheduling verbs are one keystroke away in the
            menu, and "Today" stays as the one-click common case. */}
        <div className="flex shrink-0 items-center gap-1.5 opacity-0 transition-opacity duration-fast focus-within:opacity-100 group-hover:opacity-100">
          <Button
            type="button"
            size="sm"
            variant="soft"
            onClick={() => void actions.moveToToday()}
          >
            <CalendarCheck className="h-3.5 w-3.5" />
            Today
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => void actions.startToday()}
          >
            <Play className="h-3.5 w-3.5" />
            Start
          </Button>
          <Menu
            align="end"
            trigger={
              <IconButton
                icon={MoreHorizontal}
                label={`More actions for ${task.title}`}
                variant="secondary"
                size="sm"
              />
            }
          >
            <ScheduleMenuItems task={task} onEdit={onEdit} />
          </Menu>
        </div>
      </div>
    </div>
  );
}

/** Compact card for narrow board columns; all actions live in a hover menu. */
function BacklogBoardCard({ task, onEdit }: { task: Task; onEdit: () => void }) {
  const { ref: highlightRef, highlighted } = useTaskHighlight<HTMLDivElement>(task.id);

  return (
    <div
      ref={highlightRef}
      className={cn(
        "group rounded-lg border border-border bg-surface p-3 shadow-card transition-colors duration-fast hover:border-border-strong",
        highlighted && "border-primary ring-2 ring-primary/60"
      )}
    >
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1 text-sm font-medium leading-snug text-foreground">
          {task.title}
        </h3>
        <span className="-mr-1 -mt-1 shrink-0 opacity-0 transition-opacity duration-fast focus-within:opacity-100 group-hover:opacity-100">
          <Menu
            align="end"
            trigger={<IconButton icon={MoreHorizontal} label="Task actions" size="sm" />}
          >
            <ScheduleMenuItems task={task} onEdit={onEdit} />
          </Menu>
        </span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
        <TaskMeta task={task} />
      </div>
    </div>
  );
}

/** Dense single-line row for the list view; secondary actions live in a menu. */
function BacklogTaskRow({ task, onEdit }: { task: Task; onEdit: () => void }) {
  const categories = useTaskStore((state) => state.categories);
  const actions = useBacklogTaskActions(task);
  const category = categories.find((item) => item.id === task.category_id);
  const { ref: highlightRef, highlighted } = useTaskHighlight<HTMLDivElement>(task.id);

  return (
    <div
      ref={highlightRef}
      className={cn(
        "@container group flex items-center gap-3 px-4 py-2.5 transition-colors duration-fast hover:bg-muted/50",
        highlighted && "bg-primary-soft/60"
      )}
    >
      <CategoryDot color={category?.color} />
      <span
        className="min-w-0 flex-1 truncate text-sm font-medium text-foreground"
        title={task.title}
      >
        {task.title}
      </span>

      {/* The meta cluster can't shrink (half a badge is worse than none), and
          the group card around this list is `overflow-hidden` — so on a narrow
          canvas it used to push Today and the menu straight off the row. It
          drops out below ~30rem of row instead; the card view carries the same
          facts with room to wrap. */}
      <div className="hidden shrink-0 items-center gap-2.5 text-xs text-muted-foreground @[30rem]:flex">
        <AgeHint task={task} />
        {task.estimated_minutes ? (
          <span className="tabular-nums">
            {formatDurationCompact(task.estimated_minutes * 60)}
          </span>
        ) : null}
        {task.due_date ? (
          <span className="inline-flex items-center gap-1 font-medium text-foreground/70">
            <CalendarDays className="h-3 w-3" />
            {formatDateLabel(task.due_date)}
          </span>
        ) : null}
        <Badge variant={priorityBadge[task.priority]} dot>
          {PRIORITY_LABEL[task.priority]}
        </Badge>
      </div>

      <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity duration-fast focus-within:opacity-100 group-hover:opacity-100">
        <Button type="button" size="sm" variant="soft" onClick={() => void actions.moveToToday()}>
          <CalendarCheck className="h-3.5 w-3.5" />
          Today
        </Button>
        <Menu
          align="end"
          trigger={<IconButton icon={MoreHorizontal} label="Task actions" size="sm" />}
        >
          <ScheduleMenuItems task={task} onEdit={onEdit} />
        </Menu>
      </div>
    </div>
  );
}

/**
 * Inline editor shared by all views; framed adds its own card chrome and
 * stacked keeps fields in a single column for narrow containers.
 */
export function BacklogTaskEditor({
  task,
  framed,
  stacked = false,
  onClose
}: {
  task: Task;
  framed: boolean;
  stacked?: boolean;
  onClose: () => void;
}) {
  const categories = useTaskStore((state) => state.categories);
  const updateTask = useTaskStore((state) => state.updateTask);
  const startWeekOnMonday = useSettingsStore(
    (state) => state.settings.startWeekOnMonday
  );

  const [title, setTitle] = useState(task.title);
  const [categoryId, setCategoryId] = useState(task.category_id ?? "inbox");
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [estimate, setEstimate] = useState(task.estimated_minutes?.toString() ?? "");
  const [dueDate, setDueDate] = useState(task.due_date ?? "");

  async function save() {
    const result = await updateTask(task.id, {
      title,
      category_id: categoryId || "inbox",
      priority,
      estimated_minutes: parseEstimateMinutes(estimate),
      due_date: dueDate || null
    });
    if (result.ok) onClose();
  }

  // Enter commits, Escape backs out — the keys an inline editor is expected to
  // answer. Only on the text fields: inside the category or date popovers,
  // Escape belongs to the popover.
  const onFieldKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (title.trim()) void save();
    } else if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className={cn(
        "@container p-4",
        framed && "rounded-xl border border-border bg-surface shadow-card"
      )}
    >
      {/* Five columns need 818px before the title gets anything, so the row
          is gated on this editor's own width — a viewport breakpoint fired at
          1024px of *window*, while the Canvas column it sits in can be half
          that with the Thread open, and the row spilled out of the page. */}
      <div
        className={cn(
          "grid gap-3",
          !stacked && "@[52rem]:grid-cols-[minmax(220px,1fr)_160px_120px_120px_150px]"
        )}
      >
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
        <Field label="Priority">
          <SelectMenu
            label="Priority"
            value={priority}
            onChange={setPriority}
            options={PRIORITY_ORDER.map((value) => ({
              value,
              label: PRIORITY_LABEL[value]
            }))}
          />
        </Field>
        <Field label="Estimate (min)">
          <Input
            type="number"
            min="1"
            value={estimate}
            onKeyDown={onFieldKeyDown}
            onChange={(event) => setEstimate(event.target.value)}
          />
        </Field>
        <Field label="Due date" hint="Empty keeps it in the backlog">
          <DateField
            label="Due date"
            value={dueDate}
            onChange={setDueDate}
            placeholder="No date"
            clearable
            startWeekOnMonday={startWeekOnMonday}
          />
        </Field>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          <X className="h-4 w-4" />
          Cancel
        </Button>
        <Button type="button" onClick={save} disabled={!title.trim()}>
          Save
        </Button>
      </div>
    </div>
  );
}
