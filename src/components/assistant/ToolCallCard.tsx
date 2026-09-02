import { AlertCircle, Check, Pencil, Play, CalendarClock, Inbox, RotateCcw, Search, Trash2, X } from "lucide-react";
import type { ComponentType } from "react";
import type { ToolCallRecord } from "../../services/ai/assistant/agentTools/types";
import { toolCallDisplay } from "../../services/ai/assistant/toolDisplay";
import { useTaskStore } from "../../stores/taskStore";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";

const ICONS: Record<string, ComponentType<{ className?: string }>> = {
  create_task: Check,
  update_task: Pencil,
  start_task: Play,
  pause_task: CalendarClock,
  complete_task: Check,
  move_to_backlog: Inbox,
  drop_task: Trash2,
  list_tasks: Search,
  get_task: Search,
  search_tasks: Search,
  list_categories: Search,
  get_calibration: Search,
  recall: Search,
  daily_summary: Search
};

type ToolCallCardProps = {
  call: ToolCallRecord;
  onApply: () => void;
  onDismiss: () => void;
  onRevert: () => void;
};

export function ToolCallCard({ call, onApply, onDismiss, onRevert }: ToolCallCardProps) {
  const Icon = ICONS[call.name] ?? Search;
  const allTasks = useTaskStore((s) => s.allTasks);
  const display = toolCallDisplay(call, allTasks);
  const pending = call.status === "pending";
  const canApply =
    call.status === "pending" || call.status === "dismissed" || call.status === "reverted" || call.status === "failed";
  const canRevert = call.status === "executed" && Boolean(call.undo);

  if (!pending) {
    return (
      <div
        className={
          "flex items-center gap-2.5 px-1 py-0.5 text-sm " +
          (call.status === "dismissed" || call.status === "reverted" ? "opacity-70" : "")
        }
      >
        <Icon
          className={
            "h-3.5 w-3.5 shrink-0 " +
            (call.status === "failed"
              ? "text-destructive"
              : call.destructive
                ? "text-destructive"
                : "text-primary")
          }
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-muted-foreground">{display.summary}</p>
          {call.status === "failed" && call.error ? (
            <p className="truncate text-xs text-destructive">{call.error}</p>
          ) : null}
        </div>
        {canRevert ? (
          <Button
            size="sm"
            variant="ghost"
            className="shrink-0"
            onClick={onRevert}
            aria-label="Revert tool call"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Revert
          </Button>
        ) : null}
        {canApply ? (
          <Button
            size="sm"
            variant={call.destructive ? "danger" : "ghost"}
            className="shrink-0"
            onClick={onApply}
            aria-label="Apply tool call"
          >
            <Check className="h-3.5 w-3.5" />
            {call.status === "failed" ? "Retry" : "Apply"}
          </Button>
        ) : null}
        <ToolStatusBadge status={call.status} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface-2 px-3 py-2.5 text-sm shadow-xs">
      <div className="flex items-center gap-2.5">
        <Icon className={"h-4 w-4 shrink-0 " + (call.destructive ? "text-destructive" : "text-primary")} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-foreground">
            {display.targetTitle ? (
              <>
                <span className="text-muted-foreground">{display.action}</span>{" "}
                <span className="font-semibold text-foreground">{display.targetTitle}</span>
              </>
            ) : (
              display.summary
            )}
          </p>
          <p className="truncate text-xs text-muted-foreground">{display.detail ?? display.summary}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <IconButton
            icon={X}
            label="Dismiss tool call"
            variant="ghost"
            size="sm"
            onClick={onDismiss}
          />
          <Button size="sm" variant={call.destructive ? "danger" : "primary"} onClick={onApply}>
            Apply
          </Button>
        </div>
      </div>
    </div>
  );
}

function ToolStatusBadge({ status }: { status: ToolCallRecord["status"] }) {
  if (status === "executed") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success-soft-foreground">
        <Check className="h-3 w-3" /> Done
      </span>
    );
  }
  if (status === "failed") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive-soft px-2 py-0.5 text-xs font-medium text-destructive-soft-foreground">
        <AlertCircle className="h-3 w-3" /> Failed
      </span>
    );
  }
  if (status === "reverted") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
        <RotateCcw className="h-3 w-3" /> Reverted
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
      <X className="h-3 w-3" /> Dismissed
    </span>
  );
}
