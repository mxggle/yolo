import { createId } from "../../../../utils/id";
import { describeToolCallForDisplay } from "../toolDisplay";
import { effectivePermissionLevel, mayForceExecute, type RunOrigin } from "./origin";
import { isDestructive, needsConfirm, queuedWriteError } from "./permissions";
import { toolByName } from "./registry";
import type {
  AgentToolDeps,
  PermissionLevel,
  ToolCallRecord,
  ToolResult,
  UndoOp
} from "./types";

export type ToolExecutionKind = "read" | "queued" | "executed" | "failed" | "aborted";

export type ToolExecutionOutcome = {
  kind: ToolExecutionKind;
  feedback: string;
  result?: ToolResult;
  record?: ToolCallRecord;
};

export type ExecuteToolCallInput = {
  name: string;
  args: unknown;
  level: PermissionLevel;
  deps: AgentToolDeps;
  signal?: AbortSignal;
  /** Confirmation-card Apply has already obtained the required confirmation.
   *  Ignored for `trigger` runs — nobody clicked. */
  forceExecute?: boolean;
  /** Who started this run. Defaults to `deps.origin`, then `user`. */
  origin?: RunOrigin;
  /** Reuse the persisted card id when applying a queued call. */
  recordId?: string;
};

function expectedUpdatedAtFor(undo: UndoOp | undefined, deps: AgentToolDeps): string | undefined {
  if (!undo || undo.kind !== "restore_task") return undefined;
  return deps.store.getAllTasks().find((task) => task.id === undo.taskId)?.updated_at;
}

function aborted(signal?: AbortSignal): boolean {
  return signal?.aborted === true;
}

/**
 * The single policy boundary for registered tools. Direct model calls, PTC,
 * and confirmation-card Apply all use this path so validation, permission
 * gating, abort handling, records, and undo metadata cannot drift apart.
 *
 * **Invariant 11 is enforced here, not by the caller.** The origin travels on
 * `deps` as well as on the call, and both are consulted: a triggered run is
 * clamped to `ask` (and denied `forceExecute`) at the one place every write in
 * the app passes through, so no new call site — loop, program, or card — can
 * reintroduce an unattended write by forgetting to clamp its own level.
 */
export async function executeToolCall(input: ExecuteToolCallInput): Promise<ToolExecutionOutcome> {
  const signal = input.signal ?? input.deps.signal;
  const origin: RunOrigin = input.origin ?? input.deps.origin ?? "user";
  const level = effectivePermissionLevel(input.level, origin);
  const forceExecute = mayForceExecute(input.forceExecute, origin);
  if (aborted(signal)) return { kind: "aborted", feedback: `${input.name}: aborted before execution` };

  const tool = toolByName(input.name);
  if (!tool) return { kind: "failed", feedback: `${input.name}: unknown tool` };

  const parsed = tool.parameters.safeParse(input.args);
  if (!parsed.success) {
    return {
      kind: "failed",
      feedback: `${input.name}: invalid args - ${parsed.error.issues[0]?.message ?? "bad args"}`
    };
  }

  if (tool.category === "read") {
    if (aborted(signal)) return { kind: "aborted", feedback: `${input.name}: aborted before execution` };
    const result = await tool.execute(parsed.data, { ...input.deps, signal });
    if (aborted(signal)) return { kind: "aborted", feedback: `${input.name}: aborted`, result };
    return {
      kind: result.ok ? "read" : "failed",
      feedback: `${input.name}: ${result.ok ? result.summary : result.error}`,
      result
    };
  }

  const display = describeToolCallForDisplay(input.name, parsed.data, input.deps.store.getAllTasks());
  const base: ToolCallRecord = {
    id: input.recordId ?? createId("tc"),
    name: input.name,
    args: parsed.data,
    category: "write",
    destructive: isDestructive(tool, parsed.data),
    summary: display.summary,
    targetTitle: display.targetTitle,
    status: "pending"
  };

  if (!forceExecute && needsConfirm(tool, level, parsed.data)) {
    const unqueueable = queuedWriteError(parsed.data, input.deps);
    if (unqueueable) {
      const record = { ...base, status: "failed" as const, error: unqueueable, result: unqueueable };
      return { kind: "failed", feedback: `${input.name}: FAILED - ${unqueueable}`, record };
    }
    return {
      kind: "queued",
      feedback: `${input.name}: queued for the user's confirmation (not applied yet)`,
      record: base
    };
  }

  // This check is deliberately adjacent to the side effect. A stop arriving
  // while earlier reads were in flight must never fall through into a write.
  if (aborted(signal)) return { kind: "aborted", feedback: `${input.name}: aborted before write` };
  const result = await tool.execute(parsed.data, { ...input.deps, signal });
  if (result.ok) {
    const record: ToolCallRecord = {
      ...base,
      status: "executed",
      summary: result.summary,
      result: result.summary,
      undo: result.undo,
      expectedUpdatedAt: expectedUpdatedAtFor(result.undo, input.deps)
    };
    return { kind: "executed", feedback: `${input.name}: ${result.summary}`, result, record };
  }

  const record: ToolCallRecord = {
    ...base,
    status: "failed",
    error: result.error,
    result: result.error
  };
  return { kind: "failed", feedback: `${input.name}: FAILED - ${result.error}`, result, record };
}
