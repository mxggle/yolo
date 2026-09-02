import { Check, RotateCcw, X } from "lucide-react";
import type { AppliedChange, PendingProposal } from "../../hooks/usePendingOverlay";
import type { OverlayRow } from "../../services/ai/assistant/pendingOverlay";
import { useAssistantStore } from "../../stores/assistantStore";
import { useTaskStore } from "../../stores/taskStore";
import type { Task } from "../../types";
import { cn } from "../../utils/cn";
import { formatDateLabel } from "../../utils/date";
import { PRIORITY_LABEL } from "../../utils/taskLabels";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { TaskCard } from "./TaskCard";

/**
 * A task row that can also be a **ghost** — the agent's proposal rendered in the
 * form it would take if applied (W3, docs/agent-first-plan.md §2.2).
 *
 * The wrapper is always the same element in every state, so resolving a
 * proposal is a border/background change on a node that never moves: the ghost
 * settles in, and Apply resolves it in place. That is the whole point of the
 * ghost diff — approving a change you can already see, without the list
 * jumping underneath you.
 *
 * Nothing here writes. Apply / Dismiss / Revert are `assistantStore`'s own
 * handlers — the same ones the thread's `ToolCallCard` calls (invariant 10).
 */

const STATUS_LABEL: Record<Task["status"], string> = {
  todo: "To do",
  doing: "In progress",
  paused: "Paused",
  done: "Done",
  dropped: "Dropped"
};

type FieldChange = { label: string; before: string; after: string };

const FIELD_LABEL: Partial<Record<keyof Task, string>> = {
  title: "Title",
  description: "Notes",
  category_id: "Category",
  priority: "Priority",
  estimated_minutes: "Estimate",
  due_date: "Day",
  planned_start_time: "Start",
  planned_end_time: "End",
  status: "Status"
};

function formatField(
  key: keyof Task,
  task: Task,
  categories: { id: string; name: string }[]
): string {
  const value = task[key];
  if (key === "due_date") return typeof value === "string" ? formatDateLabel(value) : "Backlog";
  if (key === "estimated_minutes") return typeof value === "number" ? `${value}m` : "no estimate";
  if (key === "priority") return PRIORITY_LABEL[task.priority];
  if (key === "status") return STATUS_LABEL[task.status];
  if (key === "category_id") {
    return categories.find((entry) => entry.id === value)?.name ?? "Inbox";
  }
  if (value === null || value === "") return "empty";
  return String(value);
}

function describeChanges(
  row: OverlayRow,
  categories: { id: string; name: string }[]
): FieldChange[] {
  if (row.kind !== "updated") return [];
  return row.changed
    .filter((key) => FIELD_LABEL[key])
    .map((key) => ({
      label: FIELD_LABEL[key] as string,
      before: formatField(key, row.before, categories),
      after: formatField(key, row.task, categories)
    }));
}

function headlineFor(row: OverlayRow, callNames: string[]): string {
  if (row.kind === "created") return "New task";
  if (row.kind === "removed") {
    return callNames.includes("move_to_backlog") ? "Move to backlog" : "Drop";
  }
  return "Change";
}

type ProposedTaskRowProps = {
  /** The stored task this row renders, when one exists. */
  task?: Task;
  /** A pending proposal against it (or a proposed new task). */
  proposal?: PendingProposal;
  /** An applied change from the same batch that can still be reverted. */
  applied?: AppliedChange;
};

export function ProposedTaskRow({ task, proposal, applied }: ProposedTaskRowProps) {
  const categories = useTaskStore((state) => state.categories);
  const applyToolCall = useAssistantStore((state) => state.applyToolCall);
  const dismissToolCall = useAssistantStore((state) => state.dismissToolCall);
  const revertToolCall = useAssistantStore((state) => state.revertToolCall);

  const row = proposal?.row;
  const shown = row?.task ?? task;
  if (!shown) return null;

  const removing = row?.kind === "removed";
  const changes = row ? describeChanges(row, categories) : [];

  // A row folds every pending call against the same task, so Apply resolves
  // them in the order they were proposed — one store handler per call, never a
  // second implementation of apply.
  async function applyAll() {
    if (!proposal) return;
    for (const callId of proposal.callIds) {
      await applyToolCall(proposal.messageId, callId);
    }
  }

  function dismissAll() {
    if (!proposal) return;
    for (const callId of proposal.callIds) {
      dismissToolCall(proposal.messageId, callId);
    }
  }

  return (
    <div
      data-pending={proposal ? "true" : undefined}
      className={cn(
        // One element across every state: pending, applied, and plain differ
        // only by colour, so Apply is a resolve rather than a re-layout.
        "rounded-xl border motion-safe:transition-[border-color,background-color] motion-safe:duration-normal",
        proposal || applied ? "p-1.5" : "border-transparent",
        proposal
          ? "border-dashed border-primary/60 bg-primary-soft/40"
          : applied
            ? "border-transparent bg-transparent"
            : null,
        // The row a proposal supersedes reads as struck out, not deleted.
        removing && "[&_h3]:text-muted-foreground [&_h3]:line-through"
      )}
    >
      {/* A pending row is a projection, so it is shown but not operable: the
          only decisions it offers are Apply and Dismiss, below. */}
      <TaskCard task={shown} preview={Boolean(proposal)} />

      {proposal ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-2 pb-0.5 pt-2 text-xs">
          <span className="font-semibold uppercase tracking-wide text-primary">
            {headlineFor(proposal.row, proposal.callNames)}
          </span>
          {changes.map((change) => (
            <span key={change.label} className="inline-flex items-center gap-1 text-muted-foreground">
              <span className="text-subtle">{change.label}</span>
              <s className="opacity-70">{change.before}</s>
              <span aria-hidden="true">→</span>
              <span className="font-medium text-foreground">{change.after}</span>
            </span>
          ))}
          <span className="ml-auto flex shrink-0 items-center gap-1">
            <IconButton
              icon={X}
              label="Dismiss proposed change"
              variant="ghost"
              size="sm"
              onClick={dismissAll}
            />
            <Button size="sm" variant="primary" onClick={() => void applyAll()}>
              <Check className="h-3.5 w-3.5" />
              Apply
            </Button>
          </span>
        </div>
      ) : applied ? (
        <div className="flex items-center gap-2 px-2 pb-0.5 pt-2 text-xs text-muted-foreground">
          <Check className="h-3.5 w-3.5 text-success-soft-foreground" aria-hidden="true" />
          Applied
          <span className="ml-auto shrink-0">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => void revertToolCall(applied.messageId, applied.callId)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Revert
            </Button>
          </span>
        </div>
      ) : null}
    </div>
  );
}
