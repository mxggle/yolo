import { useMemo } from "react";
import {
  BACKLOG_KEY,
  pendingTaskId,
  projectPending,
  targetTaskIdFor,
  type OverlayRow
} from "../services/ai/assistant/pendingOverlay";
import type { ToolCallRecord } from "../services/ai/assistant/agentTools/types";
import type { ChatMessage } from "../services/ai/assistant/types";
import type { Task } from "../types";
import { useAssistantStore } from "../stores/assistantStore";
import { useTaskStore } from "../stores/taskStore";

/**
 * The canvas side of the ghost diff (W3).
 *
 * `projectPending` stays pure; this hook is the thin adapter that feeds it the
 * live task list and the conversation's pending tool calls, and hands back
 * everything a list needs to render proposals **in final form** and resolve them
 * in place.
 *
 * Invariant 10 holds by construction: nothing here writes. Apply / Revert /
 * Dismiss are the store's own handlers (`assistantStore.applyToolCall`,
 * `revertToolCall`, `dismissToolCall`) — the same ones the thread's
 * `ToolCallCard` calls — so the canvas is a second set of controls on one
 * mechanism, not a second mechanism.
 */

export type PendingProposal = {
  row: OverlayRow;
  /** The assistant message the calls belong to (the store handlers need it). */
  messageId: string;
  /** Every pending call folded into this row, in the order it was proposed. */
  callIds: string[];
  /** Their tool names, so the row can name what is being proposed. */
  callNames: string[];
};

/** An executed, still-revertible change from the batch on screen. */
export type AppliedChange = { messageId: string; callId: string };

export type PendingOverlay = {
  /** Proposals against a task that already exists, keyed by its id. */
  byTaskId: Map<string, PendingProposal>;
  /** Proposed new tasks, grouped by the day they would land on. */
  createdByDate: Map<string, PendingProposal[]>;
  /** Applied changes from the latest proposal that can still be reverted. */
  appliedByTaskId: Map<string, AppliedChange>;
  /**
   * React key for a stored task. A task that just materialized from a ghost row
   * keeps the ghost's key, so Apply transitions **the same DOM node** instead of
   * unmounting a ghost and mounting a stranger in its place.
   */
  keyForTask: (taskId: string) => string;
  /** Whether anything is being proposed at all (cheap guard for callers). */
  active: boolean;
};

const EMPTY: PendingOverlay = {
  byTaskId: new Map(),
  createdByDate: new Map(),
  appliedByTaskId: new Map(),
  keyForTask: (taskId) => taskId,
  active: false
};

/**
 * A cheap fingerprint of every tool call's identity and status. Selecting this
 * (rather than `messages`) keeps task lists from re-rendering on each streamed
 * token — only an actual change to the proposals moves it.
 */
function overlaySignature(messages: ChatMessage[]): string {
  let signature = "";
  for (const message of messages) {
    if (!message.toolCalls) continue;
    for (const call of message.toolCalls) {
      signature += `${message.id}:${call.id}:${call.status};`;
    }
  }
  return signature;
}

function push<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const bucket = map.get(key);
  if (bucket) bucket.push(value);
  else map.set(key, [value]);
}

function build(
  messages: ChatMessage[],
  tasks: Task[],
  today: string,
  categories: { id: string; name: string }[]
): PendingOverlay {
  const pending: { messageId: string; call: ToolCallRecord }[] = [];
  for (const message of messages) {
    for (const call of message.toolCalls ?? []) {
      if (call.status === "pending" && call.category === "write") {
        pending.push({ messageId: message.id, call });
      }
    }
  }

  // The applied/Revert controls stay scoped to the batch the user is looking at
  // — the newest message that proposed anything. Older executed calls remain
  // revertible from the thread, where their history is legible.
  let latest: ChatMessage | undefined;
  for (const message of messages) {
    if ((message.toolCalls?.length ?? 0) > 0) latest = message;
  }
  const appliedByTaskId = new Map<string, AppliedChange>();
  const materialized = new Map<string, string>(); // taskId -> callId of its create
  if (latest) {
    for (const call of latest.toolCalls ?? []) {
      if (call.status !== "executed" || !call.undo) continue;
      appliedByTaskId.set(call.undo.taskId, { messageId: latest.id, callId: call.id });
      if (call.name === "create_task" && call.undo.kind === "delete_task") {
        materialized.set(call.undo.taskId, call.id);
      }
    }
  }

  if (pending.length === 0 && appliedByTaskId.size === 0) {
    return { ...EMPTY, keyForTask: (taskId) => materialized.get(taskId) ?? taskId };
  }

  const { rows } = projectPending(
    tasks,
    pending.map((entry) => entry.call),
    { today, categories }
  );

  // Index the contributing calls by the row they fold into. A create's row is
  // addressed by its projected id; everything else by the task it acts on.
  const callsByRow = new Map<string, { messageId: string; callId: string; name: string }[]>();
  for (const { messageId, call } of pending) {
    const key = call.name === "create_task" ? pendingTaskId(call.id) : targetTaskIdFor(tasks, call);
    if (!key) continue;
    push(callsByRow, key, { messageId, callId: call.id, name: call.name });
  }

  const byTaskId = new Map<string, PendingProposal>();
  const createdByDate = new Map<string, PendingProposal[]>();
  for (const row of rows) {
    const contributing = callsByRow.get(row.task.id) ?? [];
    if (contributing.length === 0) continue;
    const proposal: PendingProposal = {
      row,
      messageId: contributing[contributing.length - 1].messageId,
      callIds: contributing.map((entry) => entry.callId),
      callNames: contributing.map((entry) => entry.name)
    };
    if (row.kind === "created") {
      push(createdByDate, row.task.due_date ?? BACKLOG_KEY, proposal);
    } else {
      byTaskId.set(row.task.id, proposal);
    }
  }

  return {
    byTaskId,
    createdByDate,
    appliedByTaskId,
    keyForTask: (taskId) => materialized.get(taskId) ?? taskId,
    active: byTaskId.size > 0 || createdByDate.size > 0
  };
}

export function usePendingOverlay(): PendingOverlay {
  const signature = useAssistantStore((state) => overlaySignature(state.messages));
  const tasks = useTaskStore((state) => state.allTasks);
  const categories = useTaskStore((state) => state.categories);
  const selectedDate = useTaskStore((state) => state.selectedDate);

  return useMemo(
    () =>
      signature.length === 0
        ? EMPTY
        : build(useAssistantStore.getState().messages, tasks, selectedDate, categories),
    // `signature` stands in for the messages read inside — it changes exactly
    // when a tool call is added, applied, reverted, or dismissed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [signature, tasks, selectedDate, categories]
  );
}
