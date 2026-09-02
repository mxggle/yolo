import { ChevronDown, Plus, Sparkles } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { hasAiKey } from "../../services/ai/aiClient";
import { smartCaptureTask } from "../../services/ai/smartCapture";
import { useSettingsStore } from "../../stores/settingsStore";
import { useTaskStore } from "../../stores/taskStore";
import { useUiStore } from "../../stores/uiStore";
import type { CreateTaskInput, TaskPriority } from "../../types";
import { toDateKey } from "../../utils/date";
import { parseEstimateMinutes } from "../../utils/duration";
import { Button } from "../ui/Button";
import { surfaceCard } from "../ui/Card";
import { CategoryDot } from "../ui/CategoryDot";
import { DateField } from "../ui/DateField";
import { Field, Input } from "../ui/Field";
import { SelectMenu, type SelectOption } from "../ui/SelectMenu";

const PRIORITY_OPTIONS: SelectOption<TaskPriority>[] = [
  { value: "high", label: "High" },
  { value: "medium", label: "Medium" },
  { value: "low", label: "Low" }
];

export function AddTaskForm() {
  const categories = useTaskStore((state) => state.categories);
  const createTask = useTaskStore((state) => state.createTask);
  const settings = useSettingsStore((state) => state.settings);
  const addToast = useUiStore((state) => state.addToast);
  const defaultCategoryId = settings.defaultCategoryId;
  const [title, setTitle] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [categoryId, setCategoryId] = useState("inbox");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [estimatedMinutes, setEstimatedMinutes] = useState("");
  const [dueDate, setDueDate] = useState(toDateKey());

  // AI fills in the details from the title alone; opening the advanced
  // fields switches to fully manual entry.
  const aiEnabled = hasAiKey(settings) && !advancedOpen;

  useEffect(() => {
    setCategoryId(defaultCategoryId || "inbox");
  }, [defaultCategoryId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Guard against re-entry: AI capture takes seconds, and a second submit
    // (e.g. Enter in the input) would create a duplicate task.
    if (pending) return;
    let input: CreateTaskInput = {
      title,
      category_id: categoryId || "inbox",
      priority,
      estimated_minutes: parseEstimateMinutes(estimatedMinutes),
      due_date: dueDate || toDateKey()
    };

    let aiError: string | null = null;
    if (aiEnabled) {
      setPending(true);
      try {
        const captured = await smartCaptureTask(settings, {
          text: title,
          categories,
          today: toDateKey(),
          defaultDueDate: toDateKey()
        });
        input = {
          ...captured,
          category_id: captured.category_id ?? (defaultCategoryId || "inbox")
        };
      } catch (error) {
        aiError = error instanceof Error ? error.message : "AI capture failed";
      } finally {
        setPending(false);
      }
    }

    const result = await createTask(input);
    if (!result.ok) return;
    if (aiError) {
      // Only claim "added" once the create actually succeeded.
      addToast({
        kind: "error",
        title: "Added without AI details",
        description: aiError
      });
    }
    setTitle("");
    setEstimatedMinutes("");
    setPriority("medium");
    setCategoryId(defaultCategoryId || "inbox");
    setDueDate(toDateKey());
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={`mb-5 p-4 ${surfaceCard}`}
    >
      <div className="mb-2.5 flex items-center gap-1.5 text-micro font-semibold uppercase text-muted-foreground">
        Add to today
        {aiEnabled ? (
          <span className="inline-flex items-center gap-1 font-medium normal-case tracking-normal text-primary">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            AI fills the details
          </span>
        ) : null}
      </div>
      {/* Wraps rather than shrinks: at pane widths the assistant leaves behind,
          a non-wrapping row squeezed the placeholder down to "What need". */}
      <div className="flex flex-wrap gap-2">
        <Input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="What needs to get done?"
          aria-label="New task title"
          className="min-w-[9rem] flex-1"
        />
        <Button type="submit" loading={pending} disabled={!title.trim()}>
          {aiEnabled ? (
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Plus className="h-4 w-4" aria-hidden="true" />
          )}
          Add
        </Button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={() => setAdvancedOpen((value) => !value)}
          aria-expanded={advancedOpen}
          className="flex items-center gap-1 rounded-sm text-xs font-medium text-muted-foreground outline-none transition-colors duration-fast hover:text-foreground"
        >
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-fast ${
              advancedOpen ? "rotate-180" : ""
            }`}
          />
          Advanced fields
        </button>
        {/* Opening advanced fields switches to fully manual entry — say so,
            instead of only swapping the sparkle icon. */}
        {hasAiKey(settings) && advancedOpen ? (
          <span className="text-xs text-subtle">
            Manual mode — AI autofill is off while advanced fields are open.
          </span>
        ) : null}
      </div>
      {advancedOpen ? (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="Category">
            <SelectMenu
              label="Category"
              value={categoryId}
              onChange={setCategoryId}
              options={categories.map((category) => ({
                value: category.id,
                label: category.name,
                adornment: <CategoryDot color={category.color} />
              }))}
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
          <Field label="Estimate (min)">
            <Input
              type="number"
              min="1"
              value={estimatedMinutes}
              onChange={(event) => setEstimatedMinutes(event.target.value)}
              placeholder="45"
            />
          </Field>
          <Field label="Due date">
            <DateField
              label="Due date"
              value={dueDate}
              onChange={setDueDate}
              className="w-full justify-start"
            />
          </Field>
        </div>
      ) : null}
    </form>
  );
}
