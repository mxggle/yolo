import { AnimatePresence } from "framer-motion";
import { ListTodo } from "lucide-react";
import { useMemo } from "react";
import { usePendingOverlay } from "../../hooks/usePendingOverlay";
import { useTaskStore } from "../../stores/taskStore";
import { toDateKey } from "../../utils/date";
import { partitionTodayTasks } from "../../utils/taskGrouping";
import { AnimatedListItem } from "../ui/AnimatedListItem";
import { Badge } from "../ui/Badge";
import { EmptyState } from "../ui/EmptyState";
import { ProposedTaskRow } from "./ProposedTaskRow";

export function TaskList() {
  const tasks = useTaskStore((state) => state.tasks);
  const today = toDateKey();
  const overlay = usePendingOverlay();
  const { overdue, today: todayTasks } = useMemo(
    () => partitionTodayTasks(tasks, today),
    [tasks, today]
  );

  // Proposed *new* tasks have no row to attach to, so they render as their own
  // ghost rows at the end of the day's list. Everything else rides on the row
  // it supersedes (see ProposedTaskRow).
  const proposedNew = overlay.createdByDate.get(today) ?? [];

  // A stored task keeps its ghost's key once it materializes, so Apply keeps
  // the same DOM node and the list never reflows around it.
  const row = (taskId: string) => overlay.keyForTask(taskId);

  if (tasks.length === 0 && proposedNew.length === 0) {
    return (
      <EmptyState
        icon={ListTodo}
        title="What do you want to move forward today?"
        hint="Add your first task above and start the clock on it."
        dashed
      />
    );
  }

  return (
    <div className="grid gap-5">
      {overdue.length > 0 ? (
        <section className="grid gap-3">
          <div className="flex items-center gap-2">
            <h3 className="text-micro font-semibold uppercase text-warning-soft-foreground">
              Overdue
            </h3>
            <Badge variant="warning">{overdue.length}</Badge>
          </div>
          <AnimatePresence initial={false}>
            {overdue.map((task) => (
              <AnimatedListItem key={row(task.id)}>
                <ProposedTaskRow
                  task={task}
                  proposal={overlay.byTaskId.get(task.id)}
                  applied={overlay.appliedByTaskId.get(task.id)}
                />
              </AnimatedListItem>
            ))}
          </AnimatePresence>
        </section>
      ) : null}

      <section className="grid gap-3">
        {overdue.length > 0 ? (
          <h3 className="text-micro font-semibold uppercase text-muted-foreground">
            Today
          </h3>
        ) : null}
        {todayTasks.length === 0 && proposedNew.length === 0 ? (
          <EmptyState
            title="Nothing scheduled for today"
            hint="Add one above, or move something over from the backlog."
            dashed
          />
        ) : (
          <AnimatePresence initial={false}>
            {todayTasks.map((task) => (
              <AnimatedListItem key={row(task.id)}>
                <ProposedTaskRow
                  task={task}
                  proposal={overlay.byTaskId.get(task.id)}
                  applied={overlay.appliedByTaskId.get(task.id)}
                />
              </AnimatedListItem>
            ))}
            {proposedNew.map((proposal) => (
              // Keyed by the call, which is the key the applied task inherits.
              <AnimatedListItem key={proposal.callIds[0]}>
                <ProposedTaskRow proposal={proposal} />
              </AnimatedListItem>
            ))}
          </AnimatePresence>
        )}
      </section>
    </div>
  );
}
