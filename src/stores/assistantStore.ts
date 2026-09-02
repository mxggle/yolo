import { create } from "zustand";
import { assistantMessageRepository } from "../db/assistantMessageRepository";
import { assistantSessionRepository } from "../db/assistantSessionRepository";
import type { AssistantSession } from "../db/types";
import { deriveSessionTitle } from "../services/ai/assistant/sessionTitle";
import { assistantMemoryRepository } from "../db/assistantMemoryRepository";
import { rankMemories, MEMORY_INJECT_K } from "../services/ai/assistant/memory/retrieve";
import { runMemoryReview, MEMORY_REVIEW_DEBOUNCE_MS } from "../services/ai/assistant/memory/runMemoryReview";
import {
  runContextSummary,
  CONTEXT_SUMMARY_DEBOUNCE_MS
} from "../services/ai/assistant/runContextSummary";
import {
  buildThreadItems,
  renderDayAggregate,
  summarizeDay
} from "../services/ai/assistant/threadItems";
import type { MemoryEntry } from "../services/ai/assistant/memory/types";
import { assistantSkillRepository } from "../db/assistantSkillRepository";
import { rankSkills, SKILL_INJECT_K } from "../services/ai/assistant/skills/rank";
import { runSkillReview, SKILL_REVIEW_DEBOUNCE_MS } from "../services/ai/assistant/skills/runSkillReview";
import type { AssistantSkill } from "../services/ai/assistant/skills/types";
import { createAgentTaskStore } from "../services/ai/assistant/agentTools/storeAdapter";
import { hasDrifted, revertToolCall as revertExecutedToolCall } from "../services/ai/assistant/agentTools/revert";
import { isDestructive } from "../services/ai/assistant/agentTools/permissions";
import { toolByName } from "../services/ai/assistant/agentTools/registry";
import { executeToolCall } from "../services/ai/assistant/agentTools/executor";
import type { ConversationRecallEntry, ToolCallRecord } from "../services/ai/assistant/agentTools/types";
import { runAssistantToolTurn } from "../services/ai/assistant/assistantRunner";
import type { RunOrigin } from "../services/ai/assistant/agentTools/origin";
import { shouldNotifyForTrigger } from "../services/ai/assistant/triggers/notify";
import type { TriggerDecision } from "../services/ai/assistant/triggers/types";
import { hasAiKey } from "../services/ai/aiClient";
import { stripToolTraceBlocks } from "../services/ai/assistant/toolTrace";
import { viewIntentFor } from "../services/ai/assistant/viewIntent";
import { streamChatV2 } from "../services/ai/chatClient";
import { loadRecallEntries, type RecallEntry } from "../services/ai/assistant/recallHistory";
import { buildAssistantContext, type AssistantStoreSnapshot } from "../services/ai/assistant/contextBuilder";
import type { ChatMessage } from "../services/ai/assistant/types";
import {
  collectSessionToolCalls,
  patchToolCall,
  restoreHistoryActions,
  toCompactedChatTurns
} from "../services/ai/assistant/conversationState";
import { buildRetrospectiveInsights } from "../services/retrospect";
import type { RetrospectiveInsights } from "../services/retrospect/types";
import { createId } from "../utils/id";
import { useRestStore } from "./restStore";
import { useSettingsStore } from "./settingsStore";
import { useTaskStore } from "./taskStore";
import { useUiStore } from "./uiStore";

export type AssistantStatus = "idle" | "thinking" | "streaming" | "error";

/** How many past messages to restore on launch. Bounds the prompt size too. */
const HISTORY_LIMIT = 40;

/** How many past messages to load for cross-session conversation recall. */
const CONVERSATION_RECALL_CAP = 200;

/** Abort controller for the in-flight stream. Kept outside Zustand state. */
let currentAbort: AbortController | null = null;

/** Debounce timer for the post-turn background memory review. */
let memoryReviewTimer: ReturnType<typeof setTimeout> | null = null;

/** Debounce timer for the post-turn background skill review (the learning loop). */
let skillReviewTimer: ReturnType<typeof setTimeout> | null = null;

/** Debounce timer for the rolling context summary (W6). */
let contextSummaryTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Today's state block for the prompt: a deterministic aggregate of everything
 * the app recorded today (W6). Recomputed on every turn and never summarized,
 * so the agent's picture of *now* is never second-hand — and computed in
 * TypeScript, so the model narrates the numbers instead of tallying rows.
 * Returns "" on an idle day (and on any failure), costing zero tokens.
 */
function buildPinnedBlock(): string {
  try {
    return renderDayAggregate(
      summarizeDay(
        buildThreadItems({
          messages: [],
          events: useTaskStore.getState().todayTimelineEvents,
          restSessions: useRestStore.getState().todayRestSessions
        })
      )
    );
  } catch {
    return ""; // invariant 13: a helper must never take down the main path
  }
}

/**
 * Schedule the debounced, fire-and-forget summary of the turns that just fell
 * out of the verbatim window — same aux lane and same discipline as the memory
 * and skill reviews. It never blocks the turn that produced it, and if it never
 * lands, the next prompt simply carries less history.
 */
function scheduleContextSummary(toSummarize: ChatMessage[]): void {
  if (toSummarize.length === 0) return;
  const sessionId = useAssistantStore.getState().activeSessionId;
  if (!sessionId) return; // nothing to persist a summary against
  const settings = useSettingsStore.getState().settings;
  if (contextSummaryTimer) clearTimeout(contextSummaryTimer);
  contextSummaryTimer = setTimeout(() => {
    contextSummaryTimer = null;
    const state = useAssistantStore.getState();
    if (state.activeSessionId !== sessionId) return; // the user moved to another thread
    const aux = settings.assistantMemoryModel.trim() || settings.aiModel;
    void runContextSummary({
      settings: { ...settings, aiModel: aux },
      sessionId,
      toSummarize,
      existingSummary: state.contextSummary,
      watermark: state.contextWatermark
    })
      .then((result) => {
        if (!result) return;
        if (useAssistantStore.getState().activeSessionId !== sessionId) return;
        useAssistantStore.setState({
          contextSummary: result.summary,
          contextWatermark: result.watermark
        });
      })
      .catch(() => {});
  }, CONTEXT_SUMMARY_DEBOUNCE_MS);
}

/** Load a session's stored summary into the cache. Best-effort: no summary is a
 *  normal state, not an error. */
async function loadContextSummary(sessionId: string): Promise<void> {
  try {
    const { summary, watermark } = await assistantSessionRepository.getSummary(sessionId);
    if (useAssistantStore.getState().activeSessionId !== sessionId) return;
    useAssistantStore.setState({ contextSummary: summary, contextWatermark: watermark });
  } catch {
    // leave the cache empty — the prompt falls back to plain truncation
  }
}

/** Schedule a debounced background skill review for the just-finished exchange. */
function scheduleSkillReview(transcript: string, assistantText: string, executedToolSummaries: string[]): void {
  const settings = useSettingsStore.getState().settings;
  if (!settings.assistantMemoryEnabled) return; // the learning loop shares the memory toggle
  if (executedToolSummaries.length < 2) return; // gate also enforces this; cheap early-out
  if (skillReviewTimer) clearTimeout(skillReviewTimer);
  skillReviewTimer = setTimeout(() => {
    skillReviewTimer = null;
    const aux = settings.assistantMemoryModel.trim() || settings.aiModel;
    void runSkillReview({
      settings: { ...settings, aiModel: aux },
      transcript,
      assistantText,
      executedToolSummaries,
      existing: useAssistantStore.getState().skills ?? []
    })
      .then(() => useAssistantStore.getState().loadSkills(true)) // refresh cache with new learning
      .catch(() => {});
  }, SKILL_REVIEW_DEBOUNCE_MS);
}

/** Schedule a debounced background memory review for the just-finished exchange. */
function scheduleMemoryReview(userText: string, assistantText: string): void {
  const settings = useSettingsStore.getState().settings;
  if (!settings.assistantMemoryEnabled) return;
  if (userText.trim().length === 0 || assistantText.trim().length === 0) return;
  if (memoryReviewTimer) clearTimeout(memoryReviewTimer);
  memoryReviewTimer = setTimeout(() => {
    memoryReviewTimer = null;
    const aux = settings.assistantMemoryModel.trim() || settings.aiModel;
    void runMemoryReview({
      settings: { ...settings, aiModel: aux },
      userText,
      assistantText,
      existing: useAssistantStore.getState().memories ?? []
    })
      .then(() => useAssistantStore.getState().loadMemories(true)) // refresh cache with new learning
      .catch(() => {});
  }, MEMORY_REVIEW_DEBOUNCE_MS);
}

/**
 * Persist a finalized message against the active session and bump the session's
 * activity timestamp so it sorts to the top of the history list. Best-effort:
 * the in-memory conversation is the source of truth for the live UI.
 */
function persistMessage(message: ChatMessage): void {
  const sessionId = useAssistantStore.getState().activeSessionId;
  void assistantMessageRepository.append(message, sessionId).catch(() => {});
  if (!sessionId) return;
  void assistantSessionRepository
    .touch(sessionId, new Date().toISOString())
    .then(() => useAssistantStore.getState().loadSessions(true))
    .catch(() => {});
}

function persistRestoredToolCallStates(messages: ChatMessage[]): void {
  for (const message of messages) {
    if (!message.toolCalls) continue;
    void assistantMessageRepository.updateToolCalls(message.id, message.toolCalls).catch(() => {});
  }
}

/**
 * Make sure there is a persisted session to attach messages to before the first
 * send of a thread. Creates one lazily (titled from the user's first message) so
 * blank "New chat" threads never hit the database. Subsequent sends only fill in
 * a missing title. Returns the active session id.
 */
async function ensureActiveSession(firstUserText: string): Promise<string> {
  const store = useAssistantStore;
  const existing = store.getState().activeSessionId;
  const title = deriveSessionTitle(firstUserText);
  if (existing) {
    if (title) {
      void assistantSessionRepository
        .setTitleIfEmpty(existing, title)
        .then(() => store.getState().loadSessions(true))
        .catch(() => {});
    }
    return existing;
  }
  const id = createId("ses");
  store.setState({ activeSessionId: id });
  try {
    await assistantSessionRepository.create({ id, title, createdAt: new Date().toISOString() });
  } catch {
    // best-effort: messages still render in-memory even if the row can't persist
  }
  void store.getState().loadSessions(true);
  return id;
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "AbortError" || /abort/i.test(error.message))
  );
}

export { restoreHistoryActions } from "../services/ai/assistant/conversationState";

type AssistantState = {
  messages: ChatMessage[];
  status: AssistantStatus;
  error: string | null;
  steps: string[];
  insights: RetrospectiveInsights | null;
  history: RecallEntry[] | null;
  memories: MemoryEntry[] | null;
  skills: AssistantSkill[] | null;
  conversations: ConversationRecallEntry[] | null;
  streamingMessageId: string | null;
  activeSessionId: string | null;
  sessions: AssistantSession[] | null;
  /** Rolling context summary for the active session, and the id of the last
   *  message it covers (W6). Both null until a summary pass lands. */
  contextSummary: string | null;
  contextWatermark: string | null;
  /** Text the user typed while a turn was running, waiting for the next step
   *  boundary. Shown in the composer so a queued steer is never invisible. */
  queuedSteer: string | null;
  hydrate: () => Promise<void>;
  loadSessions: (force?: boolean) => Promise<void>;
  newSession: () => void;
  switchSession: (id: string) => Promise<void>;
  renameSession: (id: string, title: string) => Promise<void>;
  deleteSession: (id: string) => Promise<void>;
  send: (text: string, modelText?: string) => Promise<void>;
  /** W8: queue text for the *running* turn. Consumed at the next step boundary. */
  steer: (text: string) => void;
  /** W7: run one agent-initiated turn from a fired trigger's decision. */
  runTrigger: (decision: Extract<TriggerDecision, { fire: true }>) => Promise<void>;
  stop: () => void;
  regenerateLast: () => Promise<void>;
  editUserMessage: (messageId: string, newContent: string) => Promise<void>;
  applyToolCall: (messageId: string, toolCallId: string) => Promise<void>;
  applyAllToolCalls: (messageId: string) => Promise<void>;
  revertToolCall: (messageId: string, toolCallId: string) => Promise<void>;
  dismissToolCall: (messageId: string, toolCallId: string) => void;
  clear: () => void;
  loadInsights: () => Promise<void>;
  loadHistory: () => Promise<void>;
  loadMemories: (force?: boolean) => Promise<void>;
  loadSkills: (force?: boolean) => Promise<void>;
  loadConversations: (force?: boolean) => Promise<void>;
  refreshInsights: () => Promise<void>;
};

function snapshot(): AssistantStoreSnapshot {
  const state = useTaskStore.getState();
  return {
    selectedDate: state.selectedDate,
    tasks: state.tasks,
    backlogTasks: state.backlogTasks,
    categories: state.categories,
    allTasks: state.allTasks,
    profile: useSettingsStore.getState().settings.assistantProfile,
    targetMinutes: useSettingsStore.getState().settings.dailyFocusTargetMinutes,
    assistantName: useSettingsStore.getState().settings.assistantName,
    assistantSoul: useSettingsStore.getState().settings.assistantSoul,
    permissionLevel: useSettingsStore.getState().settings.assistantPermissionLevel
  };
}

function patchToolCallAndPersist(
  get: () => AssistantState,
  set: (partial: Partial<AssistantState>) => void,
  messageId: string,
  toolCallId: string,
  patch: Partial<ToolCallRecord>
): void {
  const messages = patchToolCall(get().messages, messageId, toolCallId, patch);
  set({ messages });
  const message = messages.find((entry) => entry.id === messageId);
  if (message?.toolCalls) {
    void assistantMessageRepository.updateToolCalls(messageId, message.toolCalls).catch(() => {});
  }
}

function canApplyToolCall(status: ToolCallRecord["status"]): boolean {
  return status === "pending" || status === "dismissed" || status === "reverted" || status === "failed";
}

type ApplyOutcome = { ok: true } | { ok: false; error: string; cancelled?: boolean };

/**
 * Execute one queued write against the live store. On success it patches the
 * call to `executed`; on failure it returns the error WITHOUT marking the card
 * failed, so a batch can retry it once other changes free up the schedule.
 */
async function attemptToolCallApply(
  messageId: string,
  call: ToolCallRecord,
  get: () => AssistantState,
  set: (partial: Partial<AssistantState>) => void
): Promise<ApplyOutcome> {
  const tool = toolByName(call.name);
  if (!tool || tool.category !== "write") return { ok: false, error: "Tool is unavailable" };

  if (isDestructive(tool, call.args)) {
    const confirmed = await useUiStore.getState().confirm({
      message: `${call.summary}?`,
      confirmLabel: "Apply",
      danger: true
    });
    if (!confirmed) return { ok: false, error: "Not confirmed", cancelled: true };
  }

  const adapter = createAgentTaskStore();
  const ctx = buildAssistantContext(snapshot(), get().insights);
  try {
    const outcome = await executeToolCall({
      name: call.name,
      args: call.args,
      level: "auto",
      forceExecute: true,
      recordId: call.id,
      deps: {
        store: adapter,
        ctx,
        insights: get().insights,
        history: get().history ?? [],
        conversations: get().conversations ?? [],
        sessionToolCalls: collectSessionToolCalls(get().messages),
        onReverted: (revertedMessageId, revertedCallId) =>
          patchToolCallAndPersist(get, set, revertedMessageId, revertedCallId, { status: "reverted" }),
        now: () => new Date().toISOString()
      }
    });
    if (outcome.kind !== "executed" || !outcome.record) {
      return { ok: false, error: outcome.result?.ok === false ? outcome.result.error : outcome.feedback };
    }

    await adapter.refresh();
    patchToolCallAndPersist(get, set, messageId, call.id, outcome.record);
    // Flash the affected card in the (now visible) task list so the user sees
    // exactly what landed. Both undo kinds carry the task id; reads/pause don't.
    const affectedTaskId = outcome.record.undo?.taskId;
    if (affectedTaskId) useUiStore.getState().highlightTask(affectedTaskId);
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Could not apply this change" };
  }
}

export const useAssistantStore = create<AssistantState>((set, get) => ({
  messages: [],
  status: "idle",
  error: null,
  steps: [],
  insights: null,
  history: null,
  memories: null,
  skills: null,
  conversations: null,
  streamingMessageId: null,
  activeSessionId: null,
  sessions: null,
  contextSummary: null,
  contextWatermark: null,
  queuedSteer: null,

  hydrate: async () => {
    if (get().messages.length > 0 || get().activeSessionId) return; // already loaded this session
    try {
      const sessions = await assistantSessionRepository.list();
      set({ sessions });
      const latest = sessions[0];
      if (!latest) return; // no history yet — the first send creates a session
      const restored = restoreHistoryActions(
        await assistantMessageRepository.getBySession(latest.id, HISTORY_LIMIT)
      );
      persistRestoredToolCallStates(restored);
      // Don't clobber a conversation the user started while we were loading.
      if (get().messages.length === 0 && !get().activeSessionId) {
        set({ activeSessionId: latest.id, messages: restored });
        void loadContextSummary(latest.id);
      }
    } catch {
      // Best-effort: a fresh conversation is fine if history can't be loaded.
    }
  },

  loadSessions: async (force = false) => {
    if (!force && get().sessions) return; // cached for the session
    try {
      set({ sessions: await assistantSessionRepository.list() });
    } catch {
      set({ sessions: [] }); // best-effort
    }
  },

  /** Start a fresh, empty thread. The session row is created lazily on first send
   *  so we never accumulate empty sessions. No-op when already on a blank thread. */
  newSession: () => {
    if (get().messages.length === 0 && !get().activeSessionId) return;
    if (currentAbort) {
      currentAbort.abort();
      currentAbort = null;
    }
    set({
      activeSessionId: null,
      messages: [],
      status: "idle",
      error: null,
      steps: [],
      streamingMessageId: null,
      queuedSteer: null,
      contextSummary: null,
      contextWatermark: null
    });
  },

  switchSession: async (id) => {
    if (get().activeSessionId === id) return;
    if (currentAbort) {
      currentAbort.abort();
      currentAbort = null;
    }
    try {
      const restored = restoreHistoryActions(
        await assistantMessageRepository.getBySession(id, HISTORY_LIMIT)
      );
      persistRestoredToolCallStates(restored);
      set({
        activeSessionId: id,
        messages: restored,
        status: "idle",
        error: null,
        steps: [],
        streamingMessageId: null,
        queuedSteer: null,
        contextSummary: null,
        contextWatermark: null
      });
      void loadContextSummary(id);
    } catch {
      // Leave the current thread in place if the switch can't load.
    }
  },

  renameSession: async (id, title) => {
    const trimmed = title.trim();
    if (trimmed.length === 0) return;
    try {
      await assistantSessionRepository.rename(id, trimmed);
    } catch {
      // best-effort
    }
    await get().loadSessions(true);
  },

  deleteSession: async (id) => {
    try {
      await assistantSessionRepository.delete(id);
    } catch {
      // best-effort
    }
    await get().loadSessions(true);
    if (get().activeSessionId !== id) return;
    // The active thread was deleted — fall back to the most recent remaining
    // session, or a blank new thread if none are left.
    const next = (get().sessions ?? []).find((session) => session.id !== id);
    if (next) {
      await get().switchSession(next.id);
    } else {
      set({ activeSessionId: null, messages: [], status: "idle", error: null, steps: [], streamingMessageId: null });
    }
  },

  send: async (text, modelText) => {
    const trimmed = text.trim();
    if (trimmed.length === 0) return;
    const status = get().status;
    if (status === "thinking" || status === "streaming") return;

    const trimmedModel = modelText?.trim();
    const userMessage: ChatMessage = {
      id: createId("msg"),
      role: "user",
      content: trimmed,
      modelContent: trimmedModel && trimmedModel !== trimmed ? trimmedModel : undefined,
      createdAt: new Date().toISOString()
    };
    const history = [...get().messages, userMessage];
    set({ messages: history, status: "thinking", error: null, steps: [], streamingMessageId: null });
    await ensureActiveSession(trimmed);
    persistMessage(userMessage);
    await runStreamFrom(history);
  },

  /**
   * Mid-run steering (W8). The composer stays live during a run; Enter while
   * busy lands here instead of starting a second turn.
   *
   * The text is appended to the thread immediately — a steer you can't see is
   * indistinguishable from one that was swallowed — and queued for the loop,
   * which folds it in at its next step boundary. Writes that already executed
   * stay executed; Revert is the escape hatch, not a fake rollback.
   */
  steer: (text) => {
    const trimmed = text.trim();
    if (trimmed.length === 0) return;
    const status = get().status;
    if (status !== "thinking" && status !== "streaming") return;

    const message: ChatMessage = {
      id: createId("msg"),
      role: "user",
      content: trimmed,
      createdAt: new Date().toISOString()
    };
    // A second steer before the first is consumed appends, rather than
    // replacing: both were typed, both should reach the model.
    const pending = get().queuedSteer;
    set({
      messages: [...get().messages, message],
      queuedSteer: pending ? `${pending}\n${trimmed}` : trimmed
    });
    persistMessage(message);
  },

  /**
   * The trigger run lane (W7): one normal turn the user did not ask for.
   *
   * The synthetic prompt is *not* appended to the thread — nobody typed it —
   * so what lands is a single agent-initiated assistant message. Its permission
   * ceiling is `ask` regardless of the user's global level; that is enforced in
   * the executor (invariant 11), and `origin` is what carries it there.
   */
  runTrigger: async (decision) => {
    const status = get().status;
    if (status === "thinking" || status === "streaming") return;
    const settings = useSettingsStore.getState().settings;
    if (!hasAiKey(settings)) return; // a triggered run without a key can only fail

    await ensureActiveSession(decision.label);
    const history = get().messages;
    set({ status: "thinking", error: null, steps: [], streamingMessageId: null });
    await runStreamFrom(history, {
      origin: "trigger",
      triggerPrompt: decision.prompt,
      triggerLabel: decision.label
    });
  },

  stop: () => {
    const status = get().status;
    if (status !== "thinking" && status !== "streaming") return;
    currentAbort?.abort();
  },

  regenerateLast: async () => {
    if (get().status !== "idle") return;
    const messages = get().messages;
    let lastAssistantIdx = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") {
        lastAssistantIdx = i;
        break;
      }
    }
    if (lastAssistantIdx === -1) return;
    const removed = messages[lastAssistantIdx];
    const remaining = messages.slice(0, lastAssistantIdx);
    set({ messages: remaining, status: "thinking", error: null, steps: [], streamingMessageId: null });
    void assistantMessageRepository.deleteOne(removed.id).catch(() => {});
    await runStreamFrom(remaining);
  },

  editUserMessage: async (messageId, newContent) => {
    if (get().status !== "idle") return;
    const trimmed = newContent.trim();
    if (trimmed.length === 0) return;
    const messages = get().messages;
    const idx = messages.findIndex((m) => m.id === messageId && m.role === "user");
    if (idx === -1) return;
    const edited: ChatMessage = { ...messages[idx], content: trimmed };
    const kept = [...messages.slice(0, idx), edited];
    set({ messages: kept, status: "thinking", error: null, steps: [], streamingMessageId: null });
    void assistantMessageRepository.deleteAfter(messageId).catch(() => {});
    persistMessage(edited);
    await runStreamFrom(kept);
  },

  applyToolCall: async (messageId, toolCallId) => {
    const message = get().messages.find((entry) => entry.id === messageId);
    const call = message?.toolCalls?.find((entry) => entry.id === toolCallId);
    if (!call || !canApplyToolCall(call.status)) return;

    const outcome = await attemptToolCallApply(messageId, call, get, set);
    if (!outcome.ok && !outcome.cancelled) {
      patchToolCallAndPersist(get, set, messageId, toolCallId, {
        status: "failed",
        error: outcome.error,
        result: outcome.error
      });
      useUiStore.getState().addToast({ kind: "error", title: "Could not apply", description: outcome.error });
    }
  },

  applyAllToolCalls: async (messageId) => {
    // Apply every queued change in one go. Reschedules in a batch can briefly
    // collide while the OTHER task still sits in its old slot, so we make
    // repeated passes: each task that lands frees its slot for the next, and we
    // stop once a full pass makes no progress. Whatever still can't apply is a
    // genuine conflict and is surfaced as failed.
    const batchable = (status: ToolCallRecord["status"]) => status === "pending" || status === "failed";
    const errors = new Map<string, string>();
    const skip = new Set<string>(); // destructive/cancelled cards: attempt once, never re-prompt
    let appliedCount = 0;

    for (;;) {
      const message = get().messages.find((entry) => entry.id === messageId);
      const pending = (message?.toolCalls ?? []).filter((call) => batchable(call.status) && !skip.has(call.id));
      if (pending.length === 0) break;

      let progressed = false;
      for (const call of pending) {
        const outcome = await attemptToolCallApply(messageId, call, get, set);
        if (outcome.ok) {
          progressed = true;
          appliedCount += 1;
          errors.delete(call.id);
        } else {
          const tool = toolByName(call.name);
          if (outcome.cancelled) {
            skip.add(call.id);
            errors.delete(call.id);
          } else {
            errors.set(call.id, outcome.error);
            if (tool && isDestructive(tool, call.args)) skip.add(call.id); // don't re-prompt
          }
        }
      }
      if (!progressed) break;
    }

    const finalMessage = get().messages.find((entry) => entry.id === messageId);
    let failedCount = 0;
    for (const call of finalMessage?.toolCalls ?? []) {
      if (batchable(call.status) && errors.has(call.id)) {
        failedCount += 1;
        patchToolCallAndPersist(get, set, messageId, call.id, {
          status: "failed",
          error: errors.get(call.id),
          result: errors.get(call.id)
        });
      }
    }

    if (appliedCount > 0) {
      useUiStore.getState().addToast({
        kind: failedCount > 0 ? "info" : "success",
        title:
          failedCount > 0
            ? `Applied ${appliedCount}, ${failedCount} still conflict`
            : `Applied ${appliedCount} change${appliedCount === 1 ? "" : "s"}`
      });
    } else if (failedCount > 0) {
      useUiStore.getState().addToast({
        kind: "error",
        title: "Couldn't apply these changes",
        description: "They conflict with your current schedule."
      });
    }
  },

  revertToolCall: async (messageId, toolCallId) => {
    const message = get().messages.find((entry) => entry.id === messageId);
    const call = message?.toolCalls?.find((entry) => entry.id === toolCallId);
    if (!call || call.status !== "executed" || !call.undo) return;

    const adapter = createAgentTaskStore();
    const currentTask = useTaskStore.getState().allTasks.find((task) => task.id === call.undo?.taskId);
    if (hasDrifted(call, currentTask)) {
      const confirmed = await useUiStore.getState().confirm({
        message: "This task changed after the assistant edited it. Revert anyway?",
        confirmLabel: "Revert"
      });
      if (!confirmed) return;
    }

    const result = await revertExecutedToolCall(call, adapter);
    if (result.ok) {
      await adapter.refresh();
      patchToolCallAndPersist(get, set, messageId, toolCallId, { status: "reverted" });
      return;
    }

    const detail = result.message ?? "Could not revert this change";
    patchToolCallAndPersist(get, set, messageId, toolCallId, { status: "failed", error: detail });
    useUiStore.getState().addToast({ kind: "error", title: "Could not revert", description: detail });
  },

  dismissToolCall: (messageId, toolCallId) => {
    patchToolCallAndPersist(get, set, messageId, toolCallId, { status: "dismissed" });
  },

  loadInsights: async () => {
    if (get().insights) return; // cached for the session
    try {
      const insights = await buildRetrospectiveInsights();
      set({ insights });
    } catch {
      // Analytics are best-effort; the assistant still works without them.
      set({ insights: null });
    }
  },

  loadHistory: async () => {
    if (get().history) return; // cached for the session
    try {
      set({ history: await loadRecallEntries() });
    } catch {
      // Recall is best-effort; the assistant still works without history.
      set({ history: [] });
    }
  },

  loadMemories: async (force = false) => {
    if (!force && get().memories) return; // cached for the session
    try {
      set({ memories: await assistantMemoryRepository.getActive() });
    } catch {
      set({ memories: [] }); // best-effort
    }
  },

  loadSkills: async (force = false) => {
    if (!force && get().skills) return; // cached for the session
    try {
      set({ skills: await assistantSkillRepository.getActive() });
    } catch {
      set({ skills: [] }); // best-effort
    }
  },

  loadConversations: async (force = false) => {
    if (!force && get().conversations) return; // cached for the session
    try {
      const recent = await assistantMessageRepository.getRecent(CONVERSATION_RECALL_CAP);
      const conversations: ConversationRecallEntry[] = recent
        .filter((message) => message.role === "user" || message.role === "assistant")
        .map((message) => ({
          role: message.role as "user" | "assistant",
          content: message.content,
          createdAt: message.createdAt
        }));
      set({ conversations });
    } catch {
      set({ conversations: [] }); // best-effort
    }
  },

  refreshInsights: async () => {
    try {
      set({ insights: await buildRetrospectiveInsights() });
    } catch {
      set({ insights: null });
    }
  },

  /** Clear the *current* thread: delete its session + messages, then drop back
   *  to a blank new thread. A no-op session (never sent) just resets in memory. */
  clear: () => {
    if (currentAbort) {
      currentAbort.abort();
      currentAbort = null;
    }
    const sessionId = get().activeSessionId;
    set({
      messages: [],
      status: "idle",
      error: null,
      steps: [],
      streamingMessageId: null,
      queuedSteer: null,
      activeSessionId: null,
      contextSummary: null,
      contextWatermark: null
    });
    if (sessionId) {
      void assistantSessionRepository
        .delete(sessionId)
        .then(() => get().loadSessions(true))
        .catch(() => {});
    }
  }
}));

/** How a run was started, and (for triggers) what it was started to say. */
type RunOptions = {
  origin?: RunOrigin;
  /** The synthetic user turn a trigger answers. Sent to the model, never shown
   *  in the thread — nobody typed it. */
  triggerPrompt?: string;
  triggerLabel?: string;
};

/**
 * Run a tool-calling assistant turn from an existing message history (without
 * appending or persisting a new user message). Shared by `send`,
 * `regenerateLast`, `editUserMessage`, and the trigger run lane.
 */
async function runStreamFrom(history: ChatMessage[], options: RunOptions = {}): Promise<void> {
  const store = useAssistantStore;
  const origin: RunOrigin = options.origin ?? "user";
  const triggered = origin === "trigger";
  const settings = useSettingsStore.getState().settings;
  const requiredLoads: Promise<void>[] = [
    store.getState().loadInsights(),
    store.getState().loadHistory(),
    store.getState().loadConversations()
  ];
  if (settings.assistantMemoryEnabled) {
    requiredLoads.push(store.getState().loadMemories(), store.getState().loadSkills());
  }
  await Promise.all(requiredLoads);

  const lastUserText = triggered
    ? (options.triggerPrompt ?? "")
    : ([...history].reverse().find((m) => m.role === "user")?.content ?? "");
  const rankedMemories = settings.assistantMemoryEnabled
    ? rankMemories(store.getState().memories ?? [], lastUserText, MEMORY_INJECT_K)
    : [];
  const rankedSkills = settings.assistantMemoryEnabled
    ? rankSkills(store.getState().skills ?? [], lastUserText, SKILL_INJECT_K)
    : [];
  const turnSnapshot = { ...snapshot(), learnedMemories: rankedMemories, learnedSkills: rankedSkills };

  currentAbort = new AbortController();
  const controller = currentAbort;
  const signal = controller.signal;
  // A steer queued against the *previous* run is stale by definition.
  store.setState({ status: "thinking", error: null, steps: [], streamingMessageId: null, queuedSteer: null });

  /**
   * W8: hand the loop whatever the user typed while it was running, exactly
   * once. Read-and-clear here (rather than in the loop) keeps the queue's
   * ownership in one place — the loop only ever asks, at a step boundary.
   */
  const onCheckInterrupt = (): string | null => {
    if (signal.aborted) return null;
    const queued = store.getState().queuedSteer;
    if (!queued) return null;
    store.setState({ queuedSteer: null });
    return queued;
  };

  const onStep = (label: string) => store.setState((state) => ({ steps: [...state.steps, label] }));

  // Live-streaming placeholder for the final assistant answer. Created on the
  // first final-answer token (optimistically) and confirmed by onStreamStep
  // "final"; discarded if a step turns out to be tool reasoning ("reasoning"),
  // so tool-step text never leaks into the assistant bubble.
  let streamingId: string | null = null;

  function beginStreaming(): string {
    const id = createId("msg");
    streamingId = id;
    store.setState((state) => ({
      messages: [
        ...state.messages,
        { id, role: "assistant", content: "", createdAt: new Date().toISOString() }
      ],
      status: "streaming",
      streamingMessageId: id
    }));
    return id;
  }

  const onToken = (chunk: string) => {
    if (signal.aborted) return;
    const id = streamingId ?? beginStreaming();
    store.setState((state) => ({
      messages: state.messages.map((m) => (m.id === id ? { ...m, content: m.content + chunk } : m))
    }));
  };

  const onStreamStep = (_stepIndex: number, kind: "reasoning" | "final") => {
    if (signal.aborted) return;
    if (kind === "reasoning") {
      // A tool step completed — any optimistically-created placeholder held
      // tool-step text (e.g. the {tool_calls:...} JSON from the fallback path),
      // not the final answer. Discard it and drop back to the folded reasoning
      // view while the loop continues.
      if (streamingId) {
        const id = streamingId;
        streamingId = null;
        store.setState((state) => ({
          messages: state.messages.filter((m) => m.id !== id),
          status: "thinking",
          streamingMessageId: null
        }));
      }
    } else if (!streamingId) {
      // Final-answer phase with no tokens emitted yet (e.g. an empty final) —
      // create the placeholder so finalization can find it.
      beginStreaming();
    }
  };

  function finalizeAbort(rawPartialContent: string, toolCalls: ToolCallRecord[]): void {
    // A steer aimed at a run that was stopped has lost its target; it must not
    // silently become the opening instruction of whatever runs next.
    store.setState({ queuedSteer: null });
    const partialContent = stripToolTraceBlocks(rawPartialContent);
    const hasExecuted = toolCalls.some((call) => call.status === "executed");
    const hasContent = partialContent.trim().length > 0;
    const shouldPersist = hasContent || hasExecuted;
    if (streamingId) {
      const id = streamingId;
      store.setState((state) => ({
        messages: state.messages.map((m) =>
          m.id === id
            ? {
                ...m,
                content: partialContent,
                stopped: true,
                toolCalls: toolCalls.length > 0 ? toolCalls : m.toolCalls
              }
            : m
        ),
        status: "idle",
        streamingMessageId: null,
        steps: []
      }));
      if (shouldPersist) {
        const finalized = store.getState().messages.find((m) => m.id === id);
        if (finalized) persistMessage(finalized);
      } else {
        store.setState((state) => ({ messages: state.messages.filter((m) => m.id !== id) }));
      }
    } else if (shouldPersist) {
      const msg: ChatMessage = {
        id: createId("msg"),
        role: "assistant",
        content: partialContent,
        createdAt: new Date().toISOString(),
        toolCalls,
        stopped: true
      };
      store.setState((state) => ({
        messages: [...state.messages, msg],
        status: "idle",
        streamingMessageId: null,
        steps: []
      }));
      persistMessage(msg);
    } else {
      store.setState({ status: "idle", streamingMessageId: null, steps: [] });
    }
    if (currentAbort === controller) currentAbort = null;
  }

  function currentPartialContent(): string {
    if (!streamingId) return "";
    return store.getState().messages.find((m) => m.id === streamingId)?.content ?? "";
  }

  // ── Context compaction (W6) ──────────────────────────────────────────────
  // Three segments: today's state block (recomputed here, never summarized),
  // the rolling summary of older turns, then the recent turns verbatim. Both
  // ride in the *messages*, never in the system prompt — invariant 12 fixes
  // that prompt's ordering so it stays cacheable. If anything here fails, or no
  // summary exists yet, `toCompactedChatTurns` degrades to today's truncation
  // path (invariant 13: compaction never blocks a turn).
  const compacted = toCompactedChatTurns(history, {
    pinned: buildPinnedBlock(),
    summary: store.getState().contextSummary
  });

  // A triggered run has no user turn to answer, so the gate's prompt becomes
  // one — appended after compaction so it can never be trimmed away by it.
  const outgoingTurns =
    triggered && options.triggerPrompt
      ? [...compacted.turns, { role: "user" as const, content: options.triggerPrompt }]
      : compacted.turns;

  try {
    const adapter = createAgentTaskStore();
    const result = await runAssistantToolTurn(
      {
        settings,
        snapshot: turnSnapshot,
        messages: outgoingTurns,
        insights: store.getState().insights,
        history: store.getState().history ?? [],
        conversations: store.getState().conversations ?? [],
        sessionToolCalls: collectSessionToolCalls(history),
        onReverted: (messageId, toolCallId) =>
          patchToolCallAndPersist(store.getState, store.setState, messageId, toolCallId, { status: "reverted" }),
        onStep,
        onToken,
        onStreamStep,
        onCheckInterrupt,
        origin,
        signal
      },
      { store: adapter, generateChatV2: streamChatV2 }
    );

    if (signal.aborted || currentAbort !== controller) {
      // Abort: finalize the streaming placeholder as a stopped message,
      // preserving any partial content and already-executed tool records.
      finalizeAbort(currentPartialContent(), result.toolCalls);
      return;
    }

    if (result.toolCalls.some((call) => call.status === "executed")) {
      await adapter.refresh();
    }

    // Defense in depth: drop any [Tool activity ...] block the model imitated
    // in its reply — it must never reach the user or the persisted history.
    const finalContent = stripToolTraceBlocks(result.reply);

    // Nothing came back at all (e.g. an empty stream) and no tool cards to
    // show — surface an error instead of appending a blank assistant bubble.
    if (finalContent.trim().length === 0 && result.toolCalls.length === 0) {
      const emptyId = streamingId;
      const message = "The assistant returned an empty response — please try again.";
      store.setState((state) => ({
        messages: emptyId ? state.messages.filter((m) => m.id !== emptyId) : state.messages,
        status: "error",
        error: message,
        steps: [],
        streamingMessageId: null
      }));
      useUiStore.getState().addToast({ kind: "error", title: "Assistant error", description: message });
      currentAbort = null;
      return;
    }

    if (streamingId) {
      // Finalize the streaming placeholder in place with the authoritative reply.
      const id = streamingId;
      store.setState((state) => ({
        messages: state.messages.map((m) =>
          m.id === id
            ? {
                ...m,
                content: finalContent.length > 0 ? finalContent : stripToolTraceBlocks(m.content),
                toolCalls: result.toolCalls,
                ...(triggered ? { origin, triggerLabel: options.triggerLabel } : {})
              }
            : m
        ),
        status: "idle",
        streamingMessageId: null,
        steps: []
      }));
      const finalized = store.getState().messages.find((m) => m.id === id);
      if (finalized) persistMessage(finalized);
    } else {
      // No streaming happened (text-fallback / no tokens) — append the assistant message.
      const msg: ChatMessage = {
        id: createId("msg"),
        role: "assistant",
        content: finalContent,
        createdAt: new Date().toISOString(),
        toolCalls: result.toolCalls,
        ...(triggered ? { origin, triggerLabel: options.triggerLabel } : {})
      };
      store.setState((state) => ({
        messages: [...state.messages, msg],
        status: "idle",
        streamingMessageId: null,
        steps: []
      }));
      persistMessage(msg);
    }
    // ── Canvas steering (W2) ────────────────────────────────────────────────
    // The turn has settled, so the calls are final: derive where the canvas
    // should be looking and hand it to the shell. Computed here rather than in
    // assistantRunner because the runner is a pure service shared with the eval
    // harness — it has no business writing to a UI store, and this is the one
    // place that already knows a turn finished *successfully* (aborted and
    // empty-response turns return before this point and must not steer).
    // Invariant 9: derived from records that already happened, never asked of
    // the model. `applyViewIntent` drops it if the user just moved by hand.
    // A triggered run never steers the canvas. §2.1's rule — "never take the
    // wheel from someone who is reading something" — is at its sharpest when
    // the user did not speak at all: an unasked-for message may appear in the
    // thread, but it may not move what is on screen.
    if (!triggered) {
      useUiStore
        .getState()
        .applyViewIntent(
          viewIntentFor(result.toolCalls, buildAssistantContext(snapshot(), store.getState().insights))
        );
    }

    // Fold what fell out of the verbatim window into the rolling summary, so
    // the next turns still carry this morning's constraints and decisions.
    scheduleContextSummary(compacted.toSummarize);

    // The message is already in the thread; whether it also *interrupts* is a
    // separate question, and during Zen focus or Rest the answer is no (W7).
    if (triggered && options.triggerLabel) {
      const ui = useUiStore.getState();
      const mayNotify = shouldNotifyForTrigger({
        focusZen: ui.focusZen,
        restZen: ui.restZen,
        resting: Boolean(useRestStore.getState().rest)
      });
      if (mayNotify) {
        ui.addToast({
          kind: "info",
          title: options.triggerLabel,
          description: "Your assistant added a note to the thread.",
          durationMs: 12_000
        });
      }
    }

    // Only what the *user* said is worth remembering: a gate's synthetic prompt
    // is generated text, and feeding it to the memory/skill review would teach
    // the assistant its own boilerplate.
    if (finalContent.trim().length > 0 && !triggered) {
      scheduleMemoryReview(lastUserText, finalContent);
      const executedToolSummaries = result.toolCalls
        .filter((call) => call.status === "executed")
        .map((call) => call.summary);
      scheduleSkillReview(`User: ${lastUserText}\nAssistant: ${finalContent}`, finalContent, executedToolSummaries);
    }
    currentAbort = null;
  } catch (error) {
    if (isAbortError(error) || signal.aborted || currentAbort !== controller) {
      // Abort on a thrown error path: finalize the placeholder rather than
      // silently dropping it. Executed tool records from earlier steps are
      // not recoverable here (the loop threw) — content is preserved.
      finalizeAbort(currentPartialContent(), []);
      return;
    } else {
      const message = error instanceof Error ? error.message : "The assistant ran into a problem";
      const id = streamingId;
      store.setState((state) => ({
        messages: id ? state.messages.filter((m) => m.id !== id) : state.messages,
        status: "error",
        error: message,
        steps: [],
        streamingMessageId: null
      }));
      useUiStore.getState().addToast({ kind: "error", title: "Assistant error", description: message });
      currentAbort = null;
    }
  }
}
