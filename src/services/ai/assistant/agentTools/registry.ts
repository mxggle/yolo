import { clarifyTool } from "./clarify";
import { completeTaskTool } from "./completeTask";
import { createTaskTool } from "./createTask";
import { dailySummaryTool } from "./dailySummary";
import { dropTaskTool } from "./dropTask";
import { findFreeSlotsTool } from "./findFreeSlots";
import { getCalibrationTool } from "./getCalibration";
import { getTaskTool } from "./getTask";
import { listCategoriesTool } from "./listCategories";
import { listTasksTool } from "./listTasks";
import { moveToBacklogTool } from "./moveToBacklog";
import { pauseTaskTool } from "./pauseTask";
import { recallTool } from "./recall";
import { recallConversationsTool } from "./recallConversations";
import { revertChangesTool } from "./revertChanges";
import { searchTasksTool } from "./searchTasks";
import { startTaskTool } from "./startTask";
import { z } from "zod";
import type { AgentTool } from "./types";
import { updateTaskTool } from "./updateTask";
import type { ChatToolSpec } from "../../providers";

export const AGENT_TOOLS: AgentTool[] = [
  listTasksTool,
  getTaskTool,
  searchTasksTool,
  listCategoriesTool,
  getCalibrationTool,
  findFreeSlotsTool,
  recallTool,
  recallConversationsTool,
  dailySummaryTool,
  clarifyTool,
  createTaskTool,
  updateTaskTool,
  startTaskTool,
  pauseTaskTool,
  completeTaskTool,
  moveToBacklogTool,
  dropTaskTool,
  revertChangesTool
];

const BY_NAME = new Map(AGENT_TOOLS.map((tool) => [tool.name, tool]));

export function toolByName(name: string): AgentTool | undefined {
  return BY_NAME.get(name);
}

export const EXECUTE_PROGRAM_DESCRIPTION =
  "Run a small JavaScript program that calls the other tools as async functions (e.g. `const t = await list_tasks({scope:\"today\"}); for (const x of t.data) await update_task({task_id:x.id, ...});` then `return` a short summary). Prefer this for multi-step, bulk, or conditional work over many separate tool calls. Reads return their data; writes obey the same permission level. log(...) for debugging.";

export function renderToolCatalog(): string {
  const lines = AGENT_TOOLS.map((tool) => `- ${tool.name}: ${tool.description} params: ${tool.paramsHint}`);
  lines.push(`- execute_program: ${EXECUTE_PROGRAM_DESCRIPTION} params: code (required, JavaScript source)`);
  return lines.join("\n");
}

const executeProgramSchema = z.object({ code: z.string().min(1) });

/**
 * Emit plain JSON Schema (draft 2020-12) — what Anthropic and OpenAI document
 * for tool parameters. Gemini's narrower OpenAPI subset is derived from this in
 * `providers.ts`, so provider quirks stay in the provider layer and every tool
 * keeps a single authored schema.
 *
 * Do not switch this to the `openapi-3.0` target: it renders bounds in the
 * OpenAPI 3.0 spelling (`{minimum: 0, exclusiveMinimum: true}`), which is not
 * valid JSON Schema and which Gemini rejects outright.
 */
function providerSchema(schema: z.ZodType<unknown>): Record<string, unknown> {
  const generated = z.toJSONSchema(schema, {
    target: "draft-2020-12",
    io: "input",
    reused: "inline",
    unrepresentable: "any"
  }) as Record<string, unknown>;
  // Provider APIs expect a Schema Object, not a full JSON Schema document.
  const { $schema: _schema, ...parameters } = generated;
  return parameters;
}

export function nativeToolSpecs(): ChatToolSpec[] {
  const specs = AGENT_TOOLS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: providerSchema(tool.parameters)
  }));
  specs.push({
    name: "execute_program",
    description: EXECUTE_PROGRAM_DESCRIPTION,
    parameters: providerSchema(executeProgramSchema)
  });
  return specs;
}
