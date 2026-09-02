import { AGENT_TOOLS } from "../agentTools/registry";
import { executeToolCall } from "../agentTools/executor";
import type { AgentTool, AgentToolDeps, PermissionLevel, ToolCallRecord } from "../agentTools/types";
import type { HostTool } from "./types";

/** Tools that are loop-level control flow, not callable from inside a program. */
const PROGRAM_EXCLUDED = new Set(["clarify", "execute_program"]);

/**
 * Adapt the live agent-tool registry into sandbox HostTools for a PTC program.
 * Reads execute directly; writes respect the same permission gate as the JSON
 * loop (deferred → pending card) and record reversible undo ops into `records`.
 * Returns JSON-serializable result objects (never throws into the sandbox).
 */
export function buildHostTools(deps: AgentToolDeps, level: PermissionLevel, records: ToolCallRecord[]): HostTool[] {
  return AGENT_TOOLS.filter((tool) => !PROGRAM_EXCLUDED.has(tool.name)).map((tool: AgentTool) => ({
    name: tool.name,
    async execute(rawArgs: unknown, signal?: AbortSignal): Promise<unknown> {
      const outcome = await executeToolCall({
        name: tool.name,
        args: rawArgs,
        level,
        deps: { ...deps, signal: signal ?? deps.signal },
        signal: signal ?? deps.signal
      });
      if (outcome.record) records.push(outcome.record);
      if (outcome.kind === "aborted") return { ok: false, error: "aborted" };
      if (!outcome.result?.ok) {
        return outcome.kind === "queued"
          ? { ok: true, queued: true, summary: "queued for the user's confirmation (not applied yet)" }
          : { ok: false, error: outcome.result?.error ?? outcome.feedback };
      }
      return {
        ok: true,
        summary: outcome.result.summary,
        ...(tool.category === "read" ? { data: outcome.result.data ?? null } : {})
      };
    }
  }));
}
