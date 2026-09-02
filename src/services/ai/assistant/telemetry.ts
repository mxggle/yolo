import type { AiProvider } from "../../../types";
import type { PermissionLevel, ToolCallStatus } from "./agentTools/types";

export type AssistantTurnTelemetry = {
  recordedAt: string;
  provider: AiProvider;
  model: string;
  permission: PermissionLevel;
  durationMs: number;
  stepCount: number;
  terminationReason: "completed" | "clarify" | "aborted" | "max_steps" | "provider_error";
  toolOutcomes: Partial<Record<ToolCallStatus, number>>;
};

const MAX_EVENTS = 100;
const events: AssistantTurnTelemetry[] = [];

/** Local, content-free diagnostics. Prompts, task text, ids, keys, and tool
 * arguments are deliberately excluded. */
export function recordAssistantTurn(event: AssistantTurnTelemetry): void {
  events.push(Object.freeze({ ...event, toolOutcomes: { ...event.toolOutcomes } }));
  if (events.length > MAX_EVENTS) events.splice(0, events.length - MAX_EVENTS);
}

export function getAssistantTurnTelemetry(): readonly AssistantTurnTelemetry[] {
  return events.map((event) => ({ ...event, toolOutcomes: { ...event.toolOutcomes } }));
}

export function clearAssistantTurnTelemetry(): void {
  events.length = 0;
}
