import type { Task, TaskPriority, TaskStatus } from "../../../types";
import { toDateKey } from "../../../utils/date";
import { resolveTaskRef } from "./agentTools/taskRef";
import type { ToolCallRecord } from "./agentTools/types";

/**
 * **Ghost diff** (W3, docs/agent-first-plan.md §2.2).
 *
 * A pending `ToolCallRecord` already carries complete, validated arguments, so
 * it can be *projected* onto the task list to show what applying it would look
 * like — instead of asking the user to approve arguments they have to decode.
 *
 * Invariant 10 (§5): **unconfirmed writes exist only as a projection.** Nothing
 * in this module touches the database, a store, or the network; it maps
 * `(tasks, calls)` to rows and stops. `assistantStore.applyToolCall` remains the
 * single path to persistence. That separation is what keeps revert semantics
 * intact — a ghost row can never be mistaken for a row that was written.
 *
 * The projected `Task` objects are given ids that are *deliberately not*
 * task ids (`pending:<callId>`), so a projection that leaks into code expecting
 * real rows fails loudly instead of silently addressing the wrong task.
 */

export type OverlayRow =
  | { kind: "created"; task: Task; callId: string }
  | { kind: "updated"; task: Task; before: Task; changed: (keyof Task)[]; callId: string }
  | { kind: "removed"; task: Task; callId: string };

export type ProjectPendingOptions = {
  /** The day "today"/omitted `due_date` resolves to. Defaults to the real date;
   *  tests (and any caller that owns a selected date) pass it explicitly. */
  today?: string;
  /** Category id/name lookup, so a proposed recategorization can be shown by
   *  name. Absent, or an unknown name, projects as "no category". */
  categories?: { id: string; name: string }[];
};

/** `byDate` bucket for rows that end up with no due date (i.e. the backlog). */
export const BACKLOG_KEY = "backlog";

/** Prefix marking a projected task id — see the invariant note above. */
const PENDING_ID_PREFIX = "pending:";

/** The id a not-yet-created task is projected under. */
export function pendingTaskId(callId: string): string {
  return `${PENDING_ID_PREFIX}${callId}`;
}

/** True for a task that exists only as a projection. */
export function isPendingTaskId(id: string): boolean {
  return id.startsWith(PENDING_ID_PREFIX);
}

/** Task fields a pending call can be projected onto. */
const PROJECTABLE_KEYS = [
  "title",
  "description",
  "category_id",
  "priority",
  "estimated_minutes",
  "due_date",
  "planned_start_time",
  "planned_end_time",
  "status"
] as const satisfies readonly (keyof Task)[];

function argsOf(call: ToolCallRecord): Record<string, unknown> {
  return call.args && typeof call.args === "object" ? (call.args as Record<string, unknown>) : {};
}

function shiftDate(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return ymd;
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * Mirror of `agentTools/helpers.ts#resolveDueDate` for the shapes the model may
 * send. Total by design: an unparseable reference yields `undefined` ("nothing
 * was said about a day") rather than throwing — a preview must never be able to
 * break the page it is previewing on.
 */
function resolveDue(ref: unknown, today: string): string | null | undefined {
  if (ref === undefined) return undefined;
  if (ref === null || ref === "") return null;
  if (typeof ref !== "string") return undefined;
  const normalized = ref.toLowerCase();
  if (normalized === "today") return today;
  if (normalized === "yesterday") return shiftDate(today, -1);
  if (normalized === "tomorrow") return shiftDate(today, 1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(ref)) return ref;
  return undefined;
}

function resolveCategory(
  ref: unknown,
  categories: { id: string; name: string }[]
): string | null | undefined {
  if (ref === undefined) return undefined;
  if (ref === null || ref === "") return null;
  if (typeof ref !== "string") return undefined;
  const needle = ref.trim().toLowerCase();
  const match = categories.find(
    (entry) => entry.id.toLowerCase() === needle || entry.name.toLowerCase() === needle
  );
  // An unknown name would be *created* on apply; there is no id to show yet, so
  // the ghost row simply carries no category rather than inventing one.
  return match ? match.id : null;
}

function optionalString(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return typeof value === "string" ? value : undefined;
}

function optionalNumber(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function optionalPriority(value: unknown): TaskPriority | undefined {
  return value === "low" || value === "medium" || value === "high" ? value : undefined;
}

function optionalStatus(value: unknown): TaskStatus | undefined {
  return value === "todo" || value === "doing" || value === "paused" || value === "done" || value === "dropped"
    ? value
    : undefined;
}

/** Field edits a `create_task` / `update_task` call asks for, normalized. */
function fieldPatch(call: ToolCallRecord, options: Required<ProjectPendingOptions>): Partial<Task> {
  const args = argsOf(call);
  const patch: Partial<Task> = {};

  const title = optionalString(args.title);
  if (typeof title === "string") patch.title = title;

  const description = optionalString(args.description);
  if (description !== undefined) patch.description = description;

  const category = resolveCategory(args.category, options.categories);
  if (category !== undefined) patch.category_id = category;

  const priority = optionalPriority(args.priority);
  if (priority !== undefined) patch.priority = priority;

  const estimate = optionalNumber(args.estimated_minutes);
  if (estimate !== undefined) patch.estimated_minutes = estimate;

  const due = resolveDue(args.due_date, options.today);
  if (due !== undefined) patch.due_date = due;

  const start = optionalString(args.planned_start_time);
  if (start !== undefined) patch.planned_start_time = start;

  const end = optionalString(args.planned_end_time);
  if (end !== undefined) patch.planned_end_time = end;

  const status = optionalStatus(args.status);
  if (status !== undefined) patch.status = status;

  return patch;
}

function projectCreate(call: ToolCallRecord, options: Required<ProjectPendingOptions>): Task | null {
  const patch = fieldPatch(call, options);
  if (!patch.title) return null; // a create with no title cannot be previewed
  return {
    id: pendingTaskId(call.id),
    title: patch.title,
    description: patch.description ?? null,
    category_id: patch.category_id ?? null,
    status: patch.status ?? "todo",
    priority: patch.priority ?? "medium",
    estimated_minutes: patch.estimated_minutes ?? null,
    // create_task's contract: a new task lands on today unless it is explicitly
    // sent to the backlog. `patch.due_date` is only set when `due_date` was.
    due_date: "due_date" in patch ? patch.due_date ?? null : options.today,
    template_id: null,
    planned_start_time: patch.planned_start_time ?? null,
    planned_end_time: patch.planned_end_time ?? null,
    sort_order: null,
    // Timestamps belong to the database, which has not been touched. Leaving
    // them empty keeps the projection from posing as a stored row.
    created_at: "",
    updated_at: "",
    completed_at: null,
    dropped_at: null
  };
}

/** Which stored task a pending call acts on, or `undefined` when it acts on none. */
export function targetTaskIdFor(tasks: Task[], call: ToolCallRecord): string | undefined {
  if (call.name === "pause_task") {
    // pause_task takes no argument: it acts on whatever is running.
    return tasks.find((task) => task.status === "doing")?.id;
  }
  const ref = argsOf(call).task_id;
  if (typeof ref !== "string" || ref.trim() === "") return undefined;
  return resolveTaskRef(tasks, ref)?.id;
}

const LIFECYCLE_STATUS: Record<string, TaskStatus> = {
  start_task: "doing",
  pause_task: "paused",
  complete_task: "done"
};

/** Calls that take a task off the list it currently sits on. */
function removesRow(call: ToolCallRecord): boolean {
  if (call.name === "drop_task" || call.name === "move_to_backlog") return true;
  return call.name === "update_task" && optionalStatus(argsOf(call).status) === "dropped";
}

/** Every projectable key whose value differs between two tasks. */
function changedKeys(before: Task, after: Task): (keyof Task)[] {
  return PROJECTABLE_KEYS.filter((key) => before[key] !== after[key]);
}

type Working =
  | { kind: "created"; task: Task; callId: string }
  | { kind: "updated"; before: Task; task: Task; callId: string }
  | { kind: "removed"; task: Task; callId: string };

/**
 * Project the pending writes in `calls` onto `tasks`.
 *
 * Only `pending` records project: an executed write is already in the data, and
 * a failed / reverted / dismissed one is not going to happen. Several pending
 * calls against the same task fold in order into a single row, so the preview
 * shows the end state the user is actually approving; `changed` is always
 * measured against the *stored* task, never the intermediate step.
 *
 * A call naming a task that no longer exists is skipped — the day moved on
 * under the proposal, and inventing a row for a task that is gone would be a
 * worse lie than showing nothing.
 */
export function projectPending(
  tasks: Task[],
  calls: ToolCallRecord[],
  options: ProjectPendingOptions = {}
): { rows: OverlayRow[]; byDate: Map<string, OverlayRow[]> } {
  const resolved: Required<ProjectPendingOptions> = {
    today: options.today ?? toDateKey(),
    categories: options.categories ?? []
  };

  // Insertion-ordered so rows come back in the order the agent proposed them.
  const working = new Map<string, Working>();

  for (const call of calls) {
    if (call.status !== "pending" || call.category !== "write") continue;

    if (call.name === "create_task") {
      const task = projectCreate(call, resolved);
      if (task) working.set(task.id, { kind: "created", task, callId: call.id });
      continue;
    }

    const targetId = targetTaskIdFor(tasks, call);
    if (!targetId) continue;
    const stored = tasks.find((task) => task.id === targetId);
    if (!stored) continue;

    const existing = working.get(targetId);
    // Once a row is removed, later calls against it have nothing left to show.
    if (existing?.kind === "removed") continue;
    const current = existing?.task ?? stored;

    if (removesRow(call)) {
      working.set(targetId, { kind: "removed", task: current, callId: call.id });
      continue;
    }

    let next: Task;
    if (call.name === "update_task") {
      next = { ...current, ...fieldPatch(call, resolved) };
    } else if (call.name in LIFECYCLE_STATUS) {
      next = { ...current, status: LIFECYCLE_STATUS[call.name] };
    } else {
      continue; // revert_changes and anything unmapped: nothing to preview
    }

    working.set(targetId, { kind: "updated", before: stored, task: next, callId: call.id });
  }

  const rows: OverlayRow[] = [];
  for (const entry of working.values()) {
    if (entry.kind === "updated") {
      const changed = changedKeys(entry.before, entry.task);
      // A no-op edit is not a change the user has to look at.
      if (changed.length === 0) continue;
      rows.push({ kind: "updated", task: entry.task, before: entry.before, changed, callId: entry.callId });
    } else {
      rows.push(entry);
    }
  }

  const byDate = new Map<string, OverlayRow[]>();
  for (const row of rows) {
    // Created / updated rows group by where they *land*; a removed row groups by
    // where it still sits, because that is the list it has to be struck out on.
    const key = row.task.due_date ?? BACKLOG_KEY;
    const bucket = byDate.get(key);
    if (bucket) bucket.push(row);
    else byDate.set(key, [row]);
  }

  return { rows, byDate };
}
