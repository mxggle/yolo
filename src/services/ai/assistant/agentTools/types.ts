import type { z } from "zod";
import type { RunOrigin } from "./origin";
import type { CreateTaskInput, Task, UpdateTaskInput } from "../../../../types";
import type { RetrospectiveInsights } from "../../../retrospect/types";
import type { RecallEntry } from "../recallHistory";
import type { AssistantContext } from "../types";

export type ToolCategory = "read" | "write";

export type TaskUndoSnapshot = Pick<
  Task,
  | "title"
  | "description"
  | "category_id"
  | "priority"
  | "estimated_minutes"
  | "due_date"
  | "planned_start_time"
  | "planned_end_time"
  | "status"
  // Lifecycle timestamps must round-trip with status, otherwise reverting a
  // done/dropped task leaves a stale completed_at/dropped_at behind.
  | "completed_at"
  | "dropped_at"
  | "updated_at"
>;

export type UndoOp =
  | { kind: "delete_task"; taskId: string }
  | { kind: "restore_task"; taskId: string; before: TaskUndoSnapshot };

export type ToolResult =
  | { ok: true; summary: string; data?: unknown; undo?: UndoOp }
  | { ok: false; error: string };

export interface AgentTaskStore {
  getAllTasks(): Task[];
  getCategories(): { id: string; name: string }[];
  /** Total recorded focus time, including a currently open entry. */
  getTaskDurationSeconds?: (id: string) => Promise<number>;
  createTask(input: CreateTaskInput): Promise<{ ok: boolean; id?: string; message?: string }>;
  updateTask(id: string, input: UpdateTaskInput): Promise<{ ok: boolean; message?: string }>;
  deleteTask(id: string): Promise<{ ok: boolean; message?: string }>;
  startTask(id: string): Promise<"started" | "failed">;
  pauseActiveTask(): Promise<{ ok: boolean; message?: string }>;
  completeTask(id: string, note?: string): Promise<{ ok: boolean; message?: string }>;
  dropTask(id: string): Promise<{ ok: boolean; message?: string }>;
  moveTaskToBacklog(id: string): Promise<{ ok: boolean; message?: string }>;
  ensureCategory(name: string): Promise<string>;
  refresh(): Promise<void>;
}

/** A past assistant-conversation message, for cross-session recall. */
export type ConversationRecallEntry = {
  role: "user" | "assistant";
  content: string;
  createdAt: string;
};

/** One write executed earlier in this conversation, eligible for revert. */
export type SessionToolCall = { messageId: string; call: ToolCallRecord };

export type AgentToolDeps = {
  store: AgentTaskStore;
  ctx: AssistantContext;
  insights: RetrospectiveInsights | null;
  history: RecallEntry[];
  conversations?: ConversationRecallEntry[];
  /** Executed writes from earlier in this conversation (oldest first), for revert_changes. */
  sessionToolCalls?: SessionToolCall[];
  /** Notifies the UI that a past tool-call card was reverted by the assistant. */
  onReverted?: (messageId: string, toolCallId: string) => void;
  now: () => string;
  /** Who started the run these tools are executing inside. Absent means `user`.
   *  Carried on deps (not just per call) so every path that spreads deps — the
   *  loop, the PTC bridge, card Apply — keeps invariant 11's ceiling attached
   *  to the run instead of re-deriving it. */
  origin?: RunOrigin;
  /** Cancellation for the entire assistant turn. Tools must check this before
   * every side effect and pass it to cancellable I/O where available. */
  signal?: AbortSignal;
};

export type AgentTool = {
  name: string;
  category: ToolCategory;
  /** Static destructiveness. For tools whose risk depends on the arguments
   *  (e.g. update_task only when status→dropped), see `destructiveFor`. */
  destructive: boolean;
  /** Per-call override: returns true when *these* args make the call destructive.
   *  Falls back to `destructive` when absent. */
  destructiveFor?: (args: unknown) => boolean;
  /** Requires a confirmation card in Auto even when not destructive. Use this
   * for multi-entity operations that cannot yet provide a complete UndoOp. */
  confirmInAuto?: boolean;
  confirmInAutoFor?: (args: unknown) => boolean;
  description: string;
  paramsHint: string;
  parameters: z.ZodType<unknown>;
  execute: (args: unknown, deps: AgentToolDeps) => Promise<ToolResult>;
};

export type PermissionLevel = "plan" | "ask" | "auto";

export type ToolCallStatus = "executed" | "pending" | "failed" | "reverted" | "dismissed";

export type ToolCallRecord = {
  id: string;
  name: string;
  args: unknown;
  category: ToolCategory;
  destructive: boolean;
  summary: string;
  targetTitle?: string;
  status: ToolCallStatus;
  result?: string;
  error?: string;
  undo?: UndoOp;
  expectedUpdatedAt?: string;
};
