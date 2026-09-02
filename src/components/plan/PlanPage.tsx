import { CalendarClock, Check, Pencil, Plus, Trash2, X } from "lucide-react";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { validateTemplateSchedule } from "../../services/scheduleConflictService";
import { useSettingsStore } from "../../stores/settingsStore";
import { useTaskStore } from "../../stores/taskStore";
import { useUiStore } from "../../stores/uiStore";
import type {
  Category,
  RecurrenceType,
  TaskPriority,
  TaskTemplate
} from "../../types";
import { resolveCategoryColor } from "../../utils/category";
import { cn } from "../../utils/cn";
import { formatDurationCompact, parseEstimateMinutes } from "../../utils/duration";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { CategoryDot } from "../ui/CategoryDot";
import { EmptyState } from "../ui/EmptyState";
import { Field, Input } from "../ui/Field";
import { IconButton } from "../ui/IconButton";
import { PageHeader } from "../ui/PageHeader";
import { SelectMenu, type SelectOption } from "../ui/SelectMenu";
import { Switch } from "../ui/Switch";
import { TimeField } from "../ui/TimeField";
import { surfaceCard, surfaceCardInteractive } from "../ui/Card";

const weekDays = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 7, label: "Sun" }
];

const RECURRENCE_OPTIONS: SelectOption<RecurrenceType>[] = [
  { value: "daily", label: "Every day" },
  { value: "weekdays", label: "Weekdays" },
  { value: "weekly", label: "Custom week" }
];

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  high: "High",
  medium: "Medium",
  low: "Low"
};

const PRIORITY_OPTIONS: SelectOption<TaskPriority>[] = (
  ["high", "medium", "low"] as TaskPriority[]
).map((value) => ({ value, label: PRIORITY_LABELS[value] }));

function categoryOptions(categories: Category[]): SelectOption<string>[] {
  return categories.map((category) => ({
    value: category.id,
    label: category.name,
    adornment: <CategoryDot color={category.color} />
  }));
}

function formatRecurrence(
  template: Pick<TaskTemplate, "recurrence_type" | "recurrence_days">
): string {
  if (template.recurrence_type === "daily") return "Every day";
  if (template.recurrence_type === "weekdays") return "Weekdays";
  const labels = weekDays
    .filter((day) => template.recurrence_days.includes(day.value))
    .map((day) => day.label);
  return labels.length > 0 ? labels.join(", ") : "No days";
}

function toggleDay(days: number[], day: number): number[] {
  return days.includes(day)
    ? days.filter((value) => value !== day)
    : [...days, day].sort((a, b) => a - b);
}

function DayPicker({
  days,
  onChange
}: {
  days: number[];
  onChange: (days: number[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {weekDays.map((day) => {
        const selected = days.includes(day.value);
        return (
          <button
            key={day.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(toggleDay(days, day.value))}
            className={cn(
              "h-9 w-11 rounded-md border text-xs font-semibold outline-none",
              "transition-[background-color,border-color,box-shadow,transform] duration-fast active:scale-95 focus-visible:shadow-ring",
              selected
                ? "yolo-brand-gradient border-primary bg-primary text-primary-foreground shadow-sm"
                : "border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground"
            )}
          >
            {day.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The shape every plan item is edited through — the new-item form and the
 * inline editor are the same five decisions, so they share one layout and one
 * column rhythm rather than drifting apart.
 */
function TemplateFields({
  categories,
  title,
  onTitle,
  startTime,
  onStartTime,
  endTime,
  onEndTime,
  recurrenceType,
  onRecurrenceType,
  recurrenceDays,
  onRecurrenceDays,
  categoryId,
  onCategoryId,
  priority,
  onPriority,
  estimate,
  onEstimate,
  titlePlaceholder,
  autoFocusTitle,
  onFieldKeyDown
}: {
  categories: Category[];
  title: string;
  onTitle: (value: string) => void;
  startTime: string;
  onStartTime: (value: string) => void;
  endTime: string;
  onEndTime: (value: string) => void;
  recurrenceType: RecurrenceType;
  onRecurrenceType: (value: RecurrenceType) => void;
  recurrenceDays: number[];
  onRecurrenceDays: (value: number[]) => void;
  categoryId: string;
  onCategoryId: (value: string) => void;
  priority: TaskPriority;
  onPriority: (value: TaskPriority) => void;
  estimate: string;
  onEstimate: (value: string) => void;
  titlePlaceholder?: string;
  /** Inline editing starts in the title; the add form starts empty and quiet. */
  autoFocusTitle?: boolean;
  /** Enter/Escape handling for the plain text fields (see the inline editor). */
  onFieldKeyDown?: (event: React.KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    // A query container, not a viewport breakpoint: this form lives inside the
    // Canvas column, whose width the Thread takes a variable bite out of. At a
    // wide window the canvas can still be ~500px, where the four-column row
    // needs 442px before the title gets a single pixel — so the split has to be
    // decided by this form's own width.
    <div className="@container grid gap-3">
      <div className="grid gap-3 @[36rem]:grid-cols-[minmax(0,1fr)_128px_128px_150px]">
        <Field label="Title">
          <Input
            value={title}
            placeholder={titlePlaceholder}
            autoFocus={autoFocusTitle}
            onFocus={autoFocusTitle ? (event) => event.currentTarget.select() : undefined}
            onKeyDown={onFieldKeyDown}
            onChange={(event) => onTitle(event.target.value)}
          />
        </Field>
        <Field label="Start">
          <TimeField
            label="Start time"
            value={startTime}
            onChange={onStartTime}
            clearable
            className="w-full"
          />
        </Field>
        <Field label="End">
          <TimeField
            label="End time"
            value={endTime}
            onChange={onEndTime}
            clearable
            className="w-full"
          />
        </Field>
        <Field label="Repeat">
          <SelectMenu
            label="Repeat"
            value={recurrenceType}
            onChange={onRecurrenceType}
            options={RECURRENCE_OPTIONS}
          />
        </Field>
      </div>

      <div className="grid gap-3 @[36rem]:grid-cols-[minmax(0,1fr)_128px_128px_150px]">
        <Field label="Category">
          <SelectMenu
            label="Category"
            value={categoryId}
            onChange={onCategoryId}
            options={categoryOptions(categories)}
          />
        </Field>
        <Field label="Priority">
          <SelectMenu
            label="Priority"
            value={priority}
            onChange={onPriority}
            options={PRIORITY_OPTIONS}
          />
        </Field>
        <Field label="Estimate (min)">
          <Input
            type="number"
            min="1"
            value={estimate}
            placeholder="45"
            onKeyDown={onFieldKeyDown}
            onChange={(event) => onEstimate(event.target.value)}
          />
        </Field>
        {/* Empty 4th cell keeps the two rows on the same column cadence. */}
        <div aria-hidden="true" />
      </div>

      {recurrenceType === "weekly" ? (
        <div>
          <div className="mb-2 text-xs font-medium text-muted-foreground">Days</div>
          <DayPicker days={recurrenceDays} onChange={onRecurrenceDays} />
        </div>
      ) : null}
    </div>
  );
}

function ValidationNotice({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="mt-3 rounded-md border border-destructive/30 bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground"
    >
      {message}
    </div>
  );
}

export function PlanPage() {
  const categories = useTaskStore((state) => state.categories);
  const templates = useTaskStore((state) => state.scheduleTemplates);
  const createTemplate = useTaskStore((state) => state.createScheduleTemplate);
  const defaultCategoryId = useSettingsStore(
    (state) => state.settings.defaultCategoryId
  );

  // The form used to hold the top third of the page open at all times, even
  // when you came here only to read your plan. It now opens on request — and
  // stays open by default only when there is nothing else to look at.
  const [composing, setComposing] = useState(templates.length === 0);

  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("inbox");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [estimate, setEstimate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>("daily");
  const [recurrenceDays, setRecurrenceDays] = useState([1, 2, 3, 4, 5]);

  const validation = useMemo(
    () =>
      validateTemplateSchedule(
        {
          title,
          planned_start_time: startTime || null,
          planned_end_time: endTime || null,
          estimated_minutes: parseEstimateMinutes(estimate),
          recurrence_type: recurrenceType,
          recurrence_days: recurrenceType === "weekly" ? recurrenceDays : []
        },
        templates
      ),
    [endTime, estimate, recurrenceDays, recurrenceType, startTime, templates, title]
  );

  useEffect(() => {
    setCategoryId(defaultCategoryId || "inbox");
  }, [defaultCategoryId]);

  function resetForm() {
    setTitle("");
    setEstimate("");
    setStartTime("");
    setEndTime("");
    setPriority("medium");
    setRecurrenceType("daily");
    setRecurrenceDays([1, 2, 3, 4, 5]);
    setCategoryId(defaultCategoryId || "inbox");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = await createTemplate({
      title,
      category_id: categoryId || "inbox",
      priority,
      estimated_minutes: parseEstimateMinutes(estimate),
      planned_start_time: startTime || null,
      planned_end_time: endTime || null,
      recurrence_type: recurrenceType,
      recurrence_days: recurrenceType === "weekly" ? recurrenceDays : []
    });
    if (!result.ok) return;
    resetForm();
  }

  return (
    <div className="h-full overflow-auto px-6 py-7">
      <div className="mx-auto max-w-4xl">
        <PageHeader
          icon={CalendarClock}
          eyebrow="Plan"
          title="Recurring tasks"
          description="Reusable tasks that generate today's task list automatically."
          actions={
            <Button
              type="button"
              variant={composing ? "secondary" : "primary"}
              onClick={() => setComposing((value) => !value)}
              aria-expanded={composing}
            >
              {composing ? (
                <>
                  <X className="h-4 w-4" />
                  Close
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  New plan item
                </>
              )}
            </Button>
          }
        />

        {composing ? (
          <form
            onSubmit={handleSubmit}
            className={`mb-6 ${surfaceCard} p-5 motion-safe:animate-fade-in`}
          >
            <div className="mb-4 text-micro font-semibold uppercase text-muted-foreground">
              New plan item
            </div>

            <TemplateFields
              categories={categories}
              title={title}
              onTitle={setTitle}
              titlePlaceholder="Japanese study"
              startTime={startTime}
              onStartTime={setStartTime}
              endTime={endTime}
              onEndTime={setEndTime}
              recurrenceType={recurrenceType}
              onRecurrenceType={setRecurrenceType}
              recurrenceDays={recurrenceDays}
              onRecurrenceDays={setRecurrenceDays}
              categoryId={categoryId}
              onCategoryId={setCategoryId}
              priority={priority}
              onPriority={setPriority}
              estimate={estimate}
              onEstimate={setEstimate}
            />

            {!validation.ok ? <ValidationNotice message={validation.message} /> : null}

            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  resetForm();
                  setComposing(false);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={!title.trim() || !validation.ok}>
                <Plus className="h-4 w-4" />
                Add plan
              </Button>
            </div>
          </form>
        ) : null}

        <div className="space-y-3">
          {templates.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="No plan items yet."
              hint="Add a recurring task to generate today's tasks automatically."
              action={
                !composing ? (
                  <Button type="button" size="sm" onClick={() => setComposing(true)}>
                    <Plus className="h-4 w-4" />
                    New plan item
                  </Button>
                ) : undefined
              }
              dashed
            />
          ) : (
            templates.map((template) => (
              <PlanItem key={template.id} template={template} />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function PlanItem({ template }: { template: TaskTemplate }) {
  const categories = useTaskStore((state) => state.categories);
  const updateTemplate = useTaskStore((state) => state.updateScheduleTemplate);
  const deleteTemplate = useTaskStore((state) => state.deleteScheduleTemplate);
  const confirm = useUiStore((state) => state.confirm);
  const templates = useTaskStore((state) => state.scheduleTemplates);

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(template.title);
  const [categoryId, setCategoryId] = useState(template.category_id ?? "inbox");
  const [priority, setPriority] = useState<TaskPriority>(template.priority);
  const [estimate, setEstimate] = useState(
    template.estimated_minutes?.toString() ?? ""
  );
  const [startTime, setStartTime] = useState(template.planned_start_time ?? "");
  const [endTime, setEndTime] = useState(template.planned_end_time ?? "");
  const [recurrenceType, setRecurrenceType] = useState<RecurrenceType>(
    template.recurrence_type
  );
  const [recurrenceDays, setRecurrenceDays] = useState(template.recurrence_days);

  const category = categories.find((item) => item.id === template.category_id);
  const categoryColor = resolveCategoryColor(category?.color);

  const validation = useMemo(
    () =>
      validateTemplateSchedule(
        {
          ...template,
          title,
          planned_start_time: startTime || null,
          planned_end_time: endTime || null,
          estimated_minutes: parseEstimateMinutes(estimate),
          recurrence_type: recurrenceType,
          recurrence_days: recurrenceType === "weekly" ? recurrenceDays : []
        },
        templates,
        template.id
      ),
    [
      endTime,
      estimate,
      recurrenceDays,
      recurrenceType,
      startTime,
      template,
      templates,
      title
    ]
  );

  async function saveEdit() {
    const result = await updateTemplate(template.id, {
      title,
      category_id: categoryId,
      priority,
      estimated_minutes: parseEstimateMinutes(estimate),
      planned_start_time: startTime || null,
      planned_end_time: endTime || null,
      recurrence_type: recurrenceType,
      recurrence_days: recurrenceType === "weekly" ? recurrenceDays : []
    });
    if (!result.ok) return;
    setEditing(false);
  }

  if (editing) {
    const canSave = Boolean(title.trim()) && validation.ok;

    // Enter commits, Escape backs out. On the text fields only — inside the
    // category select or a time popover, Escape belongs to the popover.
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
      <div className={`${surfaceCard} p-5`}>
        <TemplateFields
          categories={categories}
          title={title}
          onTitle={setTitle}
          startTime={startTime}
          onStartTime={setStartTime}
          endTime={endTime}
          onEndTime={setEndTime}
          recurrenceType={recurrenceType}
          onRecurrenceType={setRecurrenceType}
          recurrenceDays={recurrenceDays}
          onRecurrenceDays={setRecurrenceDays}
          categoryId={categoryId}
          onCategoryId={setCategoryId}
          priority={priority}
          onPriority={setPriority}
          estimate={estimate}
          onEstimate={setEstimate}
          autoFocusTitle
          onFieldKeyDown={onFieldKeyDown}
        />

        {!validation.ok ? <ValidationNotice message={validation.message} /> : null}

        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
            <X className="h-4 w-4" />
            Cancel
          </Button>
          <Button type="button" onClick={saveEdit} disabled={!canSave}>
            <Check className="h-4 w-4" />
            Save
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        `group relative overflow-hidden ${surfaceCard} ${surfaceCardInteractive} py-3.5 pl-5 pr-3.5`,
        !template.enabled && "opacity-70"
      )}
    >
      <span
        className="absolute inset-y-0 left-0 w-1"
        style={{
          backgroundColor: template.enabled ? categoryColor : "hsl(var(--border))"
        }}
        aria-hidden="true"
      />
      <div className="flex items-center gap-4">
        {/* A fixed-width clock column, so every row's title starts on the same
            vertical line whether or not the item has a planned time. */}
        <div className="w-[76px] shrink-0 text-center">
          {template.planned_start_time ? (
            <>
              <div className="text-sm font-semibold tabular-nums leading-tight text-foreground">
                {template.planned_start_time}
              </div>
              <div className="text-xs tabular-nums leading-tight text-muted-foreground">
                {template.planned_end_time ? `– ${template.planned_end_time}` : "onwards"}
              </div>
            </>
          ) : (
            <div className="text-xs font-medium text-subtle">Anytime</div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-foreground">
              {template.title}
            </h3>
            {!validation.ok ? (
              <Badge variant="danger" dot>
                Conflict
              </Badge>
            ) : null}
            {!template.enabled ? <Badge variant="neutral">Off</Badge> : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
            <span className="font-medium text-foreground/70">
              {formatRecurrence(template)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <CategoryDot color={category?.color} />
              {category?.name ?? "Inbox"}
            </span>
            <span aria-hidden="true">·</span>
            <span>{PRIORITY_LABELS[template.priority]}</span>
            {template.estimated_minutes ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {formatDurationCompact(template.estimated_minutes * 60)}
                </span>
              </>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {/* Editing is occasional; on/off is the control people come back for,
              so only the former is hover-revealed. */}
          <div className="flex items-center gap-0.5 opacity-0 transition-opacity duration-fast focus-within:opacity-100 group-hover:opacity-100">
            <IconButton
              icon={Pencil}
              label={`Edit ${template.title}`}
              onClick={() => setEditing(true)}
            />
            <IconButton
              icon={Trash2}
              label={`Delete ${template.title}`}
              onClick={() => {
                void (async () => {
                  if (
                    await confirm({
                      title: "Delete plan item",
                      message:
                        "Delete this plan item? Existing task history will stay.",
                      confirmLabel: "Delete",
                      danger: true
                    })
                  ) {
                    await deleteTemplate(template.id);
                  }
                })();
              }}
            />
          </div>
          <Switch
            checked={template.enabled}
            onChange={(enabled) => void updateTemplate(template.id, { enabled })}
            label={`${template.title} enabled`}
          />
        </div>
      </div>
    </div>
  );
}
