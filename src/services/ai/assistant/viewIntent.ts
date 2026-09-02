import type { ToolCallRecord } from "./agentTools/types";
import type { AssistantContext } from "./types";

/**
 * The agent's second output channel: **where the canvas should be looking** when
 * a turn ends.
 *
 * Invariant 9 (docs/agent-first-plan.md §5): this is *derived from tool calls
 * that already happened*, never asked of the model. That is what makes it cost
 * zero tokens, impossible to hallucinate, and unit-testable. Nothing in here may
 * reach for the network, the DB, or a store — the module is pure.
 */

export type CanvasRoute = "today" | "plan" | "backlog" | "my-day" | "history" | "life";

export type ViewIntent = {
  route: CanvasRoute;
  /** YYYY-MM-DD the canvas should show, when the calls imply a specific day. */
  date?: string;
  /** Task ids to flash once the canvas lands. */
  highlight: string[];
  /** Announced via aria-live, e.g. "moved 3 tasks to 2026-08-20". */
  reason: string;
};

/**
 * Statuses that count as "this happened enough to steer for".
 *
 * `executed` is obvious. `pending` counts too: under the `plan` / `ask`
 * permission levels *every* write is queued rather than run, and a canvas that
 * only moved in `auto` would be dead for most users. A pending record already
 * carries complete, validated arguments, so the destination it implies is as
 * trustworthy as an executed one.
 *
 * `failed` / `reverted` / `dismissed` never steer — moving the canvas to
 * celebrate something that did not happen is worse than not moving at all.
 */
function counts(call: ToolCallRecord): boolean {
  return call.status === "executed" || call.status === "pending";
}

function shiftDate(ymd: string, days: number): string {
  const [year, month, day] = ymd.split("-").map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return ymd;
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/**
 * Mirror of `agentTools/helpers.ts#resolveDueDate` for the shapes the model is
 * allowed to send. Deliberately total: an unparseable reference yields
 * `undefined` ("nothing was said about a day") instead of throwing, because a
 * steering hint must never be able to break a turn that already succeeded.
 */
function resolveDueDateRef(ref: unknown, today: string): string | null | undefined {
  if (ref === null) return null;
  if (typeof ref !== "string") return undefined;
  if (ref === "") return null;
  const normalized = ref.toLowerCase();
  if (normalized === "today") return today;
  if (normalized === "yesterday") return shiftDate(today, -1);
  if (normalized === "tomorrow") return shiftDate(today, 1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(ref)) return ref;
  return undefined;
}

function argsOf(call: ToolCallRecord): Record<string, unknown> {
  return call.args && typeof call.args === "object" ? (call.args as Record<string, unknown>) : {};
}

/** Lowercased id with the "task_" prefix and uuid dashes removed — matches the
 *  normalization `agentTools/taskRef.ts` uses, so a short or reflowed id the
 *  model wrote still resolves to the row the canvas has to flash. */
function bareId(ref: string): string {
  const lower = ref.trim().toLowerCase();
  const unprefixed = lower.startsWith("task_") ? lower.slice("task_".length) : lower;
  return unprefixed.replace(/-/g, "");
}

function resolveRef(ref: string, ctx: AssistantContext): string | undefined {
  const refs = ctx.allTaskRefs ?? [];
  const needle = ref.trim();
  if (!needle) return undefined;
  const exact = refs.find((entry) => entry.id === needle);
  if (exact) return exact.id;
  const bare = bareId(needle);
  if (bare.length >= 6) {
    const byPrefix = refs.filter((entry) => bareId(entry.id).startsWith(bare));
    if (byPrefix.length === 1) return byPrefix[0].id;
  }
  const lower = needle.toLowerCase();
  const byTitle = refs.filter((entry) => entry.title.trim().toLowerCase() === lower);
  if (byTitle.length === 1) return byTitle[0].id;
  return undefined;
}

/** The task this call acted on. An undo record carries the authoritative id
 *  (including for `create_task`, whose id only exists after execution); a
 *  pending call only has whatever the model typed, so that gets resolved. */
function taskIdOf(call: ToolCallRecord, ctx: AssistantContext): string | undefined {
  if (call.undo && "taskId" in call.undo && typeof call.undo.taskId === "string") {
    return call.undo.taskId;
  }
  const raw = argsOf(call).task_id;
  if (typeof raw !== "string" || raw.length === 0) return undefined;
  return resolveRef(raw, ctx);
}

/** A write's destination, before reasons and highlights are attached. */
type Landing = { route: CanvasRoute; date?: string };

function sameLanding(a: Landing, b: Landing): boolean {
  return a.route === b.route && a.date === b.date;
}

/** Where a task already lives, when the call itself did not say. */
function whereTaskLives(call: ToolCallRecord, ctx: AssistantContext): Landing | null {
  const id = taskIdOf(call, ctx);
  if (!id) return null;
  if ((ctx.backlog ?? []).some((task) => task.id === id)) return { route: "backlog" };
  if ((ctx.tasks ?? []).some((task) => task.id === id)) return { route: "today" };
  return null;
}

function landingForWrite(call: ToolCallRecord, ctx: AssistantContext): Landing | null {
  const today = ctx.today;
  switch (call.name) {
    case "move_to_backlog":
      return { route: "backlog" };

    case "create_task":
    case "update_task": {
      const due = resolveDueDateRef(argsOf(call).due_date, today);
      // Explicit null means "no day" — in this product that is the backlog.
      if (due === null) return { route: "backlog" };
      if (due !== undefined) {
        return due === today ? { route: "today" } : { route: "plan", date: due };
      }
      // No day was named. A new task defaults to today (see create_task's
      // contract); an edit to an existing one leaves it wherever it already is,
      // and if we cannot tell where that is, we say nothing.
      return call.name === "create_task" ? { route: "today" } : whereTaskLives(call, ctx);
    }

    // Lifecycle: the timer and the task it is running live on Today.
    case "start_task":
    case "pause_task":
    case "complete_task":
    case "drop_task":
      return { route: "today" };

    default:
      // revert_changes and anything unmapped: no opinion.
      return null;
  }
}

function landingForRead(call: ToolCallRecord): Landing | null {
  switch (call.name) {
    case "get_calibration":
    case "daily_summary":
      return { route: "my-day" };
    case "recall":
      return { route: "history" };
    default:
      return null;
  }
}

function plural(count: number, singular: string): string {
  return `${count} ${singular}${count === 1 ? "" : "s"}`;
}

function reasonForWrites(landing: Landing, calls: ToolCallRecord[]): string {
  const count = calls.length;
  if (landing.route === "backlog") return `moved ${plural(count, "task")} to the backlog`;
  if (landing.route === "plan") return `moved ${plural(count, "task")} to ${landing.date}`;

  // Today. When every contributing call is the same verb, say the verb.
  const verbs = new Set(calls.map((call) => call.name));
  if (verbs.size === 1) {
    switch (calls[0].name) {
      case "start_task":
        return `started ${plural(count, "task")}`;
      case "pause_task":
        return `paused ${plural(count, "task")}`;
      case "complete_task":
        return `completed ${plural(count, "task")}`;
      case "drop_task":
        return `dropped ${plural(count, "task")}`;
      case "create_task":
        return `added ${plural(count, "task")} to today`;
      default:
        break;
    }
  }
  return `updated ${plural(count, "task")} on today`;
}

function reasonForRead(route: CanvasRoute): string {
  return route === "my-day" ? "reviewed how the day went" : "looked back through your history";
}

/**
 * Derive where the canvas should look from the calls a turn actually made.
 *
 * Writes outrank reads and the **last** qualifying write wins — a turn that
 * reads the backlog and then reschedules something is about the reschedule.
 * Returning `null` is a first-class outcome: a canvas that jumps for no reason
 * is worse than one that stays put.
 */
export function viewIntentFor(calls: ToolCallRecord[], ctx: AssistantContext): ViewIntent | null {
  const usable = calls.filter(counts);

  // ── Writes outrank reads ─────────────────────────────────────────────────
  const writes = usable.filter((call) => call.category === "write");
  const landings = writes.map((call) => ({ call, landing: landingForWrite(call, ctx) }));

  let destination: Landing | null = null;
  for (const entry of landings) {
    if (entry.landing) destination = entry.landing; // last write wins
  }

  if (destination) {
    const winner = destination;
    // Every write that agrees with the winning destination contributes its task
    // to the highlight, so "move these three to Friday" flashes all three.
    const contributing = landings
      .filter((entry) => entry.landing !== null && sameLanding(entry.landing, winner))
      .map((entry) => entry.call);
    const highlight = [
      ...new Set(
        contributing.map((call) => taskIdOf(call, ctx)).filter((id): id is string => Boolean(id))
      )
    ];
    return {
      route: winner.route,
      ...(winner.date ? { date: winner.date } : {}),
      highlight,
      reason: reasonForWrites(winner, contributing)
    };
  }

  // ── Reads ────────────────────────────────────────────────────────────────
  let readLanding: Landing | null = null;
  for (const call of usable) {
    if (call.category !== "read") continue;
    const candidate = landingForRead(call);
    if (candidate) readLanding = candidate; // last read wins
  }
  if (readLanding) {
    return { route: readLanding.route, highlight: [], reason: reasonForRead(readLanding.route) };
  }

  // Nothing said anything about where to look. Stay put.
  return null;
}
