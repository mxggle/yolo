# Yolo Agent Architecture — Interview Guide

## The core idea

Yolo's assistant is a **ReAct-style single-agent runtime**. The model observes structured application context and chooses tools; the application executes those tools and returns the results to the model; the model continues until the task is complete and produces a final answer.

It is not a single LLM request, and the model never modifies the database directly. The runtime has six layers:

```text
Interaction       React AssistantDock / Composer / ToolCallCard
Control           Zustand assistantStore
Perception        contextBuilder + systemPrompt
Agent runtime     assistantRunner + toolLoop
Action            agentTools + permissions + AgentTaskStore
Domain and data   taskStore + repositories + SQLite
```

## Two interview-ready architecture diagrams

These are the only two diagrams I would draw in a short interview. The first
explains the product boundary. The second explains the design improvement I
made when multi-step work created too many repeated LLM turns.

### 1. Core AI Agent architecture

```mermaid
flowchart LR
  INTENT["User intent"]
  APP["assistantStore<br/>application controller"]
  CTX["Live context<br/>tasks · history · deterministic insights"]
  AGENT["AI AGENT RUNTIME<br/>Observe → Decide → Act → Verify<br/>bounded toolLoop"]
  MODEL["LLM<br/>reasoning + tool selection"]
  GUARD["Tool boundary<br/>registry · Zod · Plan/Ask/Auto · Undo"]
  DOMAIN["Domain boundary<br/>AgentTaskStore → taskStore<br/>schedule + lifecycle rules"]
  DB[("SQLite<br/>system of record")]

  INTENT --> APP --> CTX --> AGENT
  AGENT <--> MODEL
  AGENT --> GUARD --> DOMAIN --> DB
  DOMAIN -. "tool result / UI refresh" .-> AGENT
```

The key design decision is: **the LLM proposes intent; the runtime controls
execution; the domain layer owns correctness; SQLite owns the final state.**

### 2. Programmatic Tool Calling for multi-step work

```mermaid
flowchart TB
  REQUEST["Complex request<br/>Shift every unfinished task"]
  CHOICE{"Choose orchestration"}
  DIRECT["Direct tool calls<br/>LLM → list_tasks<br/>LLM → update_task × N<br/>many reasoning turns"]
  PTC["Programmatic Tool Calling<br/>LLM → execute_program"]
  VM["QuickJS capability-limited sandbox<br/>loops + conditions<br/>no host filesystem or network"]
  SHARED["Shared AgentTool boundary<br/>registry + Zod + permissions + UndoOp"]
  DOMAIN2["AgentTaskStore → taskStore<br/>domain validation"]
  DB2[("SQLite")]
  RESULT2["Tool results<br/>back to the Agent loop"]

  REQUEST --> CHOICE
  CHOICE --> DIRECT --> SHARED
  CHOICE --> PTC --> VM --> SHARED
  SHARED --> DOMAIN2 --> DB2 --> RESULT2
```

PTC changes orchestration, not authority. It reduces repeated LLM reasoning
turns, while every host tool still uses the same validation, permission, domain,
and undo path. Bulk mutations are still O(N), and PTC is not a transaction.

## Detailed reference diagrams (optional)

### Detailed architecture reference

```mermaid
flowchart LR
  UI["React UI"]
  STORE["assistantStore<br/>application controller"]
  CONTEXT["Context builder +<br/>system prompt"]
  AGENT["AI AGENT RUNTIME<br/>toolLoop · bounded ReAct"]
  LLM["LLM provider<br/>observe + decide"]
  TOOLS["AgentTool registry<br/>allowlist + Zod schemas"]
  POLICY{"Permission gate<br/>Plan / Ask / Auto"}
  PORT["AgentTaskStore<br/>application port"]
  DOMAIN["taskStore<br/>domain rules"]
  DB[("SQLite")]
  RESULT["Tool results +<br/>ToolCallRecord / UndoOp"]

  UI --> STORE --> CONTEXT --> AGENT
  AGENT <--> LLM
  AGENT --> TOOLS --> POLICY
  POLICY -- "approved" --> PORT --> DOMAIN --> DB
  POLICY -- "pending" --> RESULT
  DOMAIN -. "refresh UI" .-> STORE
  PORT --> RESULT
  RESULT -. "feed back into loop" .-> AGENT
```

The core AI Agent is the bounded loop in the center:

```text
Observe → Decide → Act → Observe result → Decide again
```

The model decides what should happen. The runtime validates and controls the
action. The domain layer enforces product rules. SQLite holds the final state.

## Execution flow diagram

```mermaid
sequenceDiagram
  participant U as User
  participant S as assistantStore
  participant R as assistantRunner
  participant T as toolLoop
  participant L as LLM
  participant D as Domain / SQLite

  U->>S: Move today's unfinished tasks to tomorrow
  S->>S: Load tasks, history, memories, skills, and permissions
  S->>R: snapshot + ranked context
  R->>T: system prompt + messages
  T->>L: task context + tool specs
  L-->>T: list_tasks(today)
  T->>T: Registry + Zod validation
  T-->>L: Unfinished task list
  L-->>T: update_task(...) or execute_program(...)
  T->>T: Permission / destructive-action check

  alt Auto + reversible
    T->>D: Update task due dates through taskStore
    D-->>T: Success + UndoOp
  else Plan / Ask / destructive
    T-->>S: pending ToolCallRecord
    S-->>U: Show approval card
  end

  T-->>L: Tool result
  L-->>T: Final summary
  T-->>S: reply + ToolCallRecord
  S-->>U: Reply with Apply / Revert state
```

In one sentence: **the AI Agent is not the LLM alone; it is the LLM plus the
bounded tool loop, tool registry, permission gate, and domain execution path.**

PTC, memory/skills, and the external MCP server are extensions around this core
flow. They are useful to explain only when the interviewer asks about bulk
operations, learning, or external agents.

## 1. Control layer: assistantStore orchestrates the agent

The entry point is `src/stores/assistantStore.ts`.

When the user sends a message, `assistantStore.send()` does not call the model immediately. It:

1. Saves the user message and conversation session.
2. Loads retrospective analytics, work reflections, durable memories, learned skills, and previous conversations.
3. Captures a snapshot from `taskStore` and `settingsStore`.
4. Creates an `AbortController` for cancellation and streaming state.
5. Calls `runAssistantToolTurn()` to start the agent.
6. Refreshes tasks and persists tool records after the agent finishes.
7. Starts background memory and skill reviews.

`assistantStore` is therefore the agent's application controller. It owns lifecycle and UI state, but it does not perform model reasoning or domain mutations.

## 2. Perception layer: constructing the agent's world

`src/services/ai/assistant/contextBuilder.ts` builds structured context containing:

- The currently selected date
- Today's tasks and backlog tasks
- Status, priority, estimates, deadlines, and planned times
- Categories
- User profile and agent Soul
- Permission mode
- Retrospective analytics
- Relevant memories and learned skills

`src/services/ai/assistant/systemPrompt.ts` combines this context with the agent identity, behavioral rules, permission rules, tool protocol, and generated tool catalog.

This is the agent's perception layer. The model does not receive raw SQLite rows; it receives a compact, application-specific representation of the user's task world.

## 3. Agent runtime: a bounded ReAct loop

`assistantRunner.ts` is intentionally thin. It builds the context and system prompt, then calls `runToolLoop()`.

The actual runtime is in `src/services/ai/assistant/toolLoop.ts`:

```text
for at most 12 steps:
  call the LLM

  if it returns final text:
    finish

  if it returns tool calls:
    validate the tool names and arguments
    execute reads or process writes
    append the tool results to the conversation
    call the LLM again
```

This is the ReAct pattern:

`Observe → Decide → Act → Observe result → Decide again`

For example, the model may first call `list_tasks`. The runtime returns the task list to the model. The model then calls `update_task`. That result is returned to the model, which checks whether the user's goal is complete before producing the final response.

Read tools execute concurrently because they are normally independent. Write tools execute sequentially because mutation order can affect schedule conflicts and final state.

## 4. Provider layer: one runtime for multiple model vendors

`src/services/ai/providers.ts` and `src/services/ai/chatClient.ts` normalize OpenAI, Anthropic, Gemini, and OpenAI-compatible APIs into:

```ts
{
  text: string;
  toolCalls: ParsedToolCall[];
  truncated: boolean;
}
```

OpenAI `tool_calls`, Anthropic `tool_use`, and Gemini `functionCall` responses all become the same internal `ParsedToolCall` representation.

As a result, `toolLoop` is provider-agnostic. If a provider does not support reliable native function calling, the runtime can also parse a JSON tool-call envelope as a fallback.

## 5. Action layer: the model can act only through AgentTool

`src/services/ai/assistant/agentTools/registry.ts` is the capability registry. Every regular tool implements the same contract:

```ts
type AgentTool = {
  name: string;
  category: "read" | "write";
  destructive: boolean;
  parameters: ZodSchema;
  execute(args, deps): Promise<ToolResult>;
};
```

Every model-requested operation crosses four boundaries:

```text
Model output
  → registry verifies that the tool exists
  → Zod validates the arguments
  → permissions decides whether to execute or wait for approval
  → tool.execute() calls AgentTaskStore
```

`AgentTaskStore` is the port between the agent runtime and the real application state. The adapter in `agentTools/storeAdapter.ts` forwards agent operations to the Zustand `taskStore`.

A write therefore follows this path:

```text
update_task
  → AgentTaskStore.updateTask()
  → taskStore.updateTask()
  → domain and schedule validation
  → taskRepository.updateTask()
  → SQLite
```

This is the most important boundary in the architecture: **the agent expresses intent, while the domain layer decides whether that intent is valid and how it is persisted.**

## 6. Permissions and undo are runtime concerns

`agentTools/permissions.ts` checks every write before execution:

- Plan and Ask: writes become pending approval cards.
- Auto: reversible writes execute immediately.
- Destructive operations: always wait for user confirmation.

Every successful write also returns an `UndoOp`. Creating a task records deletion as its inverse; editing a task records the previous task snapshot.

Tool-call records are persisted with assistant messages. Before reverting a task, Yolo compares its current `updated_at` value with the value after the agent's write. If the task has changed since then, Yolo asks before overwriting the newer state.

## 7. Programmatic tool calling for complex work

For work requiring loops or conditional logic, the model can call `execute_program` with a small JavaScript program.

The program does not run in the browser or Node.js. `src/services/ai/assistant/ptc/sandbox.ts` executes it inside a QuickJS VM with:

- Only allowlisted agent tools
- No host filesystem, network, or DOM
- An execution timeout
- A tool-call limit
- AbortSignal support

`ptc/registryBridge.ts` routes sandbox tool calls through the same Zod validation, permission rules, and undo recording as direct calls.

Programmatic tool calling therefore adds orchestration power, not additional system authority.

## 8. Memory and skills are asynchronous side paths

Memory and skill processing sit before and after the main runtime:

- Before a turn, deterministic TypeScript ranking selects relevant memories and skills for prompt injection.
- After a successful turn, background auxiliary-model calls decide whether to add, update, or archive durable memories and whether a multi-step workflow can become a reusable skill.

The main agent path performs the user's work. The learning path is asynchronous and best-effort, so a learning failure never breaks the current turn.

## 9. Walking a real request through the system

Suppose the user says: **“Move today's unfinished tasks to tomorrow.”**

```text
1. Composer calls assistantStore.send()
2. assistantStore loads tasks, date, permissions, history, memory, and skills
3. assistantRunner builds the prompt and starts toolLoop
4. The LLM calls list_tasks({ scope: "today" })
5. toolLoop executes the read and returns the task list to the LLM
6. The LLM calls update_task({ task_id, due_date: "tomorrow" })
   for each unfinished task
7. Zod validates the arguments
8. permissions either executes the writes or creates approval cards
9. Execution flows through AgentTaskStore → taskStore → repository → SQLite
10. Each mutation creates a ToolCallRecord and UndoOp
11. Tool results return to the LLM, which produces a final summary
12. assistantStore persists the response and refreshes the UI
13. Background memory and skill reviews may learn from the completed turn
```

That sequence is the complete Yolo in-app agent architecture.

## 10. Where the MCP server fits

The MCP server is not part of the in-app agent runtime. It is a second entry point:

```text
External agent
  → MCP stdio server
  → MCP tools
  → MCP repositories / sessionService
  → the same yolo.db
```

The in-app agent operates through Zustand and the frontend domain layer. External agents operate through a standalone Node.js MCP process. Both use the same SQLite database, but they do not yet share all domain code. That duplication is the clearest architectural debt because their business rules can drift.

While the app is open, it checks a compact database change token every second. When the MCP process changes the database, the desktop app refreshes its Zustand state.

## A 90-second interview answer

> Yolo's assistant is a ReAct-style single-agent tool runtime. `assistantStore` owns the conversation lifecycle: it gathers tasks, history, memories, skills, and permissions, then calls `assistantRunner`. The runner builds structured context and a system prompt before entering a bounded 12-step `toolLoop`. At each step, the model either returns a final answer or requests tools. The application executes the tools, feeds the results back to the model, and repeats until the goal is complete.
>
> The model cannot access the database directly. Every capability is registered as an `AgentTool`. Calls pass through the registry, Zod argument validation, and the permission layer before an `AgentTaskStore` adapter sends them to the real `taskStore`, repository layer, and SQLite. Writes produce undo records, and destructive operations require confirmation.
>
> For bulk or conditional work, the model can generate JavaScript, but it runs inside a QuickJS sandbox that exposes only the same allowlisted tools. This adds control flow without adding system privileges. Memory and skills are asynchronous side paths: they are retrieved before a turn and learned after successful turns. A separate MCP server exposes the same task data to external agents.

## One sentence that demonstrates the architecture

> This is not simply an LLM calling APIs: `assistantStore` owns lifecycle, `contextBuilder` owns perception, `toolLoop` owns ReAct reasoning, `agentTools` owns capabilities and permissions, `taskStore` owns domain rules, and SQLite owns the final state.
