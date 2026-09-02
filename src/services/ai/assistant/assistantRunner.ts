import type { AgentTaskStore, ConversationRecallEntry, PermissionLevel, SessionToolCall } from "./agentTools/types";
import { effectivePermissionLevel, type RunOrigin } from "./agentTools/origin";
import { runToolLoop, type ToolLoopDeps, type ToolLoopResult } from "./toolLoop";
import { generateChat as defaultGenerateChat } from "../chatClient";
import type { AiSettings, ChatTurn } from "../providers";
import { buildAssistantContext, type AssistantStoreSnapshot } from "./contextBuilder";
import { buildAssistantSystemPrompt } from "./systemPrompt";
import type { RecallEntry } from "./recallHistory";
import type { RetrospectiveInsights } from "../../retrospect/types";
import { recordAssistantTurn } from "./telemetry";

export type RunAssistantTurnInput = {
  settings: AiSettings;
  snapshot: AssistantStoreSnapshot;
  messages: ChatTurn[]; // full conversation history, oldest first, last = newest user turn
  insights?: RetrospectiveInsights | null; // pre-computed retrospective facts
  history?: RecallEntry[]; // trailing window of logged reflections, for the recall tool
  conversations?: ConversationRecallEntry[]; // past conversation messages, for recall_conversations
  sessionToolCalls?: SessionToolCall[]; // executed writes from earlier turns, for revert_changes
  onReverted?: (messageId: string, toolCallId: string) => void; // UI patch when revert_changes undoes a card
  onStep?: (label: string) => void; // live status as the tool loop runs
  onToken?: (chunk: string) => void; // live final-answer text deltas
  onStreamStep?: (stepIndex: number, kind: "reasoning" | "final") => void; // phase signaling
  onCheckInterrupt?: () => string | null; // W8: queued steer, read at step boundaries only
  origin?: RunOrigin; // "trigger" runs are capped at `ask` (invariant 11)
  signal?: AbortSignal;
};

export type AssistantToolRunnerDeps = Partial<ToolLoopDeps> & {
  store: AgentTaskStore;
  now?: () => string;
};

function permissionLevelFor(snapshot: AssistantStoreSnapshot): PermissionLevel {
  return snapshot.permissionLevel ?? "auto";
}

function currentLocalTimestamp(): string {
  const date = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absOffset = Math.abs(offsetMinutes);
  const offset = `${sign}${pad(Math.floor(absOffset / 60))}:${pad(absOffset % 60)}`;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}:${pad(date.getSeconds())}.${String(date.getMilliseconds()).padStart(3, "0")}${offset}`;
}

/** Run one L1 tool-calling assistant turn. Write tools are executed or queued
 * according to the permission level already captured in the snapshot — clamped
 * by the run's origin, since an agent-initiated run may only ever propose
 * (invariant 11). The clamp here is for the telemetry record and the prompt's
 * own account of its autonomy; the *enforcement* is in the executor, which
 * re-derives it from `deps.origin` rather than trusting this value. */
export async function runAssistantToolTurn(
  input: RunAssistantTurnInput,
  deps: AssistantToolRunnerDeps
): Promise<ToolLoopResult> {
  const startedAt = performance.now();
  const turnTime = deps.now ? deps.now() : currentLocalTimestamp();
  const origin: RunOrigin = input.origin ?? "user";
  const level = effectivePermissionLevel(permissionLevelFor(input.snapshot), origin);
  // The clamped level goes on the context itself, so the prompt's account of
  // the agent's autonomy and the gate the executor applies are the same number.
  const ctx = {
    ...buildAssistantContext(input.snapshot, input.insights),
    currentTime: turnTime,
    permissionLevel: level
  };
  const system = buildAssistantSystemPrompt(ctx);
  try {
    const result = await runToolLoop(
      {
        settings: input.settings,
        system,
        messages: input.messages,
        level,
        origin,
        deps: {
          origin,
          store: deps.store,
          ctx,
          insights: input.insights ?? null,
          history: input.history ?? [],
          conversations: input.conversations ?? [],
          sessionToolCalls: input.sessionToolCalls ?? [],
          onReverted: input.onReverted,
          now: () => turnTime,
          signal: input.signal
        },
        onStep: input.onStep,
        onToken: input.onToken,
        onStreamStep: input.onStreamStep,
        onCheckInterrupt: input.onCheckInterrupt,
        signal: input.signal
      },
      { generateChat: deps.generateChat ?? defaultGenerateChat, generateChatV2: deps.generateChatV2 }
    );
    const toolOutcomes = result.toolCalls.reduce<Partial<Record<import("./agentTools/types").ToolCallStatus, number>>>(
      (counts, call) => ({ ...counts, [call.status]: (counts[call.status] ?? 0) + 1 }),
      {}
    );
    recordAssistantTurn({
      recordedAt: new Date().toISOString(),
      provider: input.settings.aiProvider,
      model: input.settings.aiModel,
      permission: level,
      durationMs: Math.round(performance.now() - startedAt),
      stepCount: result.stepCount,
      terminationReason: result.terminationReason,
      toolOutcomes
    });
    return result;
  } catch (error) {
    recordAssistantTurn({
      recordedAt: new Date().toISOString(),
      provider: input.settings.aiProvider,
      model: input.settings.aiModel,
      permission: level,
      durationMs: Math.round(performance.now() - startedAt),
      stepCount: 0,
      terminationReason: input.signal?.aborted ? "aborted" : "provider_error",
      toolOutcomes: {}
    });
    throw error;
  }
}
