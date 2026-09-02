import { z } from "zod";
import { requireTask } from "./taskRef";
import type { AgentTool, AgentToolDeps, ToolResult } from "./types";

const schema = z.object({ task_id: z.string().min(1) });

export const moveToBacklogTool: AgentTool = {
  name: "move_to_backlog",
  category: "write",
  destructive: false,
  confirmInAuto: true,
  description: "Move an existing task off the calendar into the backlog.",
  paramsHint: "task_id (required)",
  parameters: schema,
  async execute(rawArgs, deps: AgentToolDeps): Promise<ToolResult> {
    try {
      const args = schema.parse(rawArgs);
      const found = requireTask(deps, args.task_id);
      if ("error" in found) return { ok: false, error: found.error };
      const task = found.task;
      const result = await deps.store.moveTaskToBacklog(task.id);
      if (!result.ok) return { ok: false, error: result.message ?? "move failed" };
      return {
        ok: true,
        summary: `Moved "${task.title}" to backlog`
      };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "invalid move" };
    }
  }
};
