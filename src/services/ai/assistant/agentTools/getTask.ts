import { z } from "zod";
import { formatDurationCompact } from "../../../../utils/duration";
import { taskLine } from "./readHelpers";
import { requireTask } from "./taskRef";
import type { AgentTool, AgentToolDeps, ToolResult } from "./types";

const schema = z.object({ task_id: z.string().min(1) });

export const getTaskTool: AgentTool = {
  name: "get_task",
  category: "read",
  destructive: false,
  description: "Fetch full details for one task, including planned start/end times and recorded time spent.",
  paramsHint: "task_id (required)",
  parameters: schema,
  async execute(rawArgs, deps: AgentToolDeps): Promise<ToolResult> {
    try {
      const args = schema.parse(rawArgs);
      const found = requireTask(deps, args.task_id);
      if ("error" in found) return { ok: false, error: found.error };
      const elapsedSeconds = deps.store.getTaskDurationSeconds
        ? await deps.store.getTaskDurationSeconds(found.task.id)
        : undefined;
      const spent = elapsedSeconds === undefined ? "" : `, spent ${formatDurationCompact(elapsedSeconds)}`;
      return {
        ok: true,
        summary: `${taskLine(found.task, deps)}${spent}`,
        data: elapsedSeconds === undefined ? found.task : { ...found.task, elapsed_seconds: elapsedSeconds }
      };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "invalid get_task args" };
    }
  }
};
