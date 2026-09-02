# Beyond Standard ReAct: What I Learned Building Sandboxed Tool Calling in My Personal AI App

> **TL;DR:** Standard ReAct tool loops become inefficient when an agent must perform data-dependent bulk updates or complex conditional logic. Repeated model turns add provider latency, consume tokens, and make it easier to lose track of items. In Yolo, we implemented **Programmatic Tool Calling (PTC)**: the LLM can write a small JavaScript program that runs inside a WebAssembly-compiled QuickJS sandbox. The program can orchestrate only explicitly exposed Yolo tools, and those tools retain the same validation, permission, and undo policies as ordinary calls.

---

## 1. The Bottleneck of Standard ReAct Loops

The standard paradigm for AI agent tool use is the **ReAct (Reason + Act)** loop:

```text
User Request ──► [LLM] ──► Call Tool 1 ──► [Host App] ──► Result ──► [LLM] ──► Call Tool 2 ...
```

ReAct works well for individual actions. It becomes less efficient when later actions depend on data returned by earlier ones, especially across a large collection.

Imagine asking an AI productivity app:
> *"Find all 15 tasks in the 'Work' category that are overdue and reschedule them to next Monday."*

A naive serial ReAct loop might execute this sequence:
1. Call `list_tasks({ scope: "overdue", category: "Work" })`.
2. Return the matching tasks to the model.
3. Ask the model to choose and issue the updates.
4. Repeat model → tool → model exchanges if the updates are emitted one at a time.

Modern tool-calling APIs can batch multiple independent calls in one model response, so ReAct does not inherently require one model turn per task. The harder case is **data-dependent orchestration**: the model must first read live results and then construct a complete, accurate set of follow-up calls.

### The Consequences:
* **Provider Latency:** Every additional LLM inference turn adds a network request and model-generation delay.
* **Token Growth:** Replaying the prompt, conversation, and growing tool trace consumes more tokens on each turn.
* **Context Drift:** Longer traces increase the chance that the model skips an item, repeats an action, or reports an incorrect count.

---

## 2. The Solution: Programmatic Tool Calling (PTC)

LLMs are good at expressing iteration and branching as code. Instead of asking the model to interpret every item across repeated turns, Yolo exposes a meta-tool named `execute_program`.

The model writes a short JavaScript snippet containing loops, filtering logic, and tool invocations:

```javascript
// Authored by the LLM in one response turn.
// The target date is resolved from Yolo's selected-day context before execution.
const targetDate = "2026-07-27";
const tasks = await list_tasks({ scope: "overdue", category: "Work" });

if (!tasks.ok) {
  return `Could not list overdue Work tasks: ${tasks.error}`;
}

let applied = 0;
let queued = 0;
let failed = 0;

for (const task of tasks.data) {
  const result = await update_task({
    task_id: task.id,
    due_date: targetDate
  });

  if (!result.ok) failed++;
  else if (result.queued) queued++;
  else applied++;
}

log(`Matched ${tasks.data.length}; applied ${applied}; queued ${queued}; failed ${failed}.`);
return { matched: tasks.data.length, applied, queued, failed, targetDate };
```

In the successful path, Yolo normally needs one model call to generate the program and one model call to interpret the result and answer the user. The program still performs one domain-tool call per affected task, but it avoids repeated provider inference between those calls. Actual latency and token savings depend on the provider, task count, tool latency, and generated trace, so they should be measured rather than assumed.

---

## 3. Deep Dive: Under the Hood of Yolo's PTC Architecture

Building Programmatic Tool Calling inside a Tauri v2 + React + TypeScript desktop app requires addressing two critical challenges: **Sandboxing Boundaries** and **Async WASM Communication**.

### A. The Sandbox Boundary: Containing Privilege, Not Utility
A sandbox does not need to make code useless. Its job is to contain authority and expose only the capabilities required for the task:
* **Without a sandbox**, an LLM-generated program executed in the host JavaScript environment could reach application globals, browser APIs, Tauri commands, or any imported host capability.
* **With the QuickJS sandbox**, the program has ordinary JavaScript language features but no direct Node.js, filesystem, network, DOM, React, or Tauri access. Its only application-level capabilities are the host functions Yolo explicitly installs, such as `list_tasks`, `update_task`, and `log`.

This is capability containment: the program can express useful control flow, but it cannot acquire new host authority by importing a package or reaching an ambient application API.

---

### B. How the Sandbox Communicates with the Host (The 4-Step FFI Protocol)

How does code executing inside an isolated QuickJS WebAssembly context read and write data in Yolo's task store and SQLite-backed persistence layer?

```text
┌───────────────────────────────────────────────────────────────────┐
│                   QuickJS WASM Sandbox (Isolated)                 │
│                                                                   │
│  Script: await list_tasks({ scope: "overdue" })                   │
│              │                                                    │
│              ▼ Calls registered host callback                     │
└──────────────┼────────────────────────────────────────────────────┘
               │ 1. Host callback intercepts and dumps arguments
               ▼
┌───────────────────────────────────────────────────────────────────┐
│                    Host Layer (sandbox.ts)                        │
│                                                                   │
│  2. Creates a QuickJS Deferred Promise and returns its handle     │
│  3. Runs the asynchronous Yolo tool                               │
│  4. Resolves the promise and pumps the QuickJS job queue          │
└───────────────────────────────────────────────────────────────────┘
```

Communication across the WASM boundary follows a four-step host-function and Deferred Promise protocol:

#### 1. Host Function Registration (FFI Bindings)
When [`sandbox.ts`](../src/services/ai/assistant/ptc/sandbox.ts) initializes QuickJS, it registers host callback functions on the VM's `globalThis` object:
```typescript
const toolFn = vm.newFunction("list_tasks", (...argHandles) => {
  // Intercepts calls from inside the QuickJS VM.
});
vm.setProp(vm.global, "list_tasks", toolFn);
```

#### 2. Argument Marshalling Across the WASM Heap
When the program calls `list_tasks({ scope: "overdue" })`, QuickJS passes handles representing the arguments. The host calls `vm.dump(argHandle)` to convert the QuickJS value into a host JavaScript value. The registry bridge then validates the value against the corresponding Zod schema before the domain tool is allowed to act on it.

#### 3. Deferred Promise Bridge for Async I/O
The host callback must return to QuickJS synchronously, while Yolo tools may wait for asynchronous store or Tauri IPC work. Yolo bridges that mismatch with a QuickJS Deferred Promise:
- The host creates a QuickJS promise with `const deferred = vm.newPromise()`.
- The callback immediately returns `deferred.handle`, leaving the QuickJS program waiting on a normal JavaScript promise.
- Host TypeScript runs the actual asynchronous tool work with `await tool.execute(...)`.

Yolo intentionally avoids nesting Asyncify-based QuickJS APIs here. The deferred-promise design keeps the host operation outside an Asyncify stack and supports repeated tool calls inside loops.

#### 4. Resolving & Job-Queue Pumping
Once the host tool completes:
- The host serializes its result into a small JSON protocol value:
  ```typescript
  const json = JSON.stringify({ __ok: true, v: hostResult });
  const handle = vm.newString(json);
  deferred.resolve(handle);
  ```
- The host calls `vm.runtime.executePendingJobs()` so QuickJS can resume the program's `await` continuation.
- While waiting, the host yields with a macrotask (`setTimeout(resolve, 0)`). This allows browser and Tauri IPC callbacks to run instead of starving them with an uninterrupted microtask chain.

---

### C. Permission & Undo Bridge
Executing tool calls inside a program does **not** grant those calls additional application authority:
* **Tool Bridge ([`registryBridge.ts`](../src/services/ai/assistant/ptc/registryBridge.ts)):** Exposed calls are selected from Yolo's tool registry, validated with their Zod schemas, and routed through the same permission decision used by direct tool calls.
* **Human-in-the-Loop Approvals:** In Plan or Ask mode, writes become pending confirmation cards rather than immediate mutations. Destructive calls remain pending even in Auto mode. The program receives `{ queued: true }` and can report proposals separately from applied changes.
* **Best-Effort Undo:** A successful mutating tool returns an `UndoOp`. Yolo records the task's post-write `updated_at` value so it can detect newer edits before restoring an older snapshot.

Undo is per operation rather than a database transaction. If a later call fails or the program times out, earlier successful calls remain applied and must be reverted individually or as a recorded group. Reverting task fields also does not recreate a time entry that a lifecycle action already closed.

The current implementation additionally limits wall-clock execution and total tool calls and honors an `AbortSignal`. These limits stop sandbox execution, but they cannot cancel a host tool that has already started unless that tool supports cancellation itself. A stricter security boundary should also configure QuickJS memory and stack limits and cap log, return-value, and serialized-result sizes.

---

## 4. Performance & Efficiency Breakdown

| Metric | Naive Serial ReAct Loop | Programmatic Tool Calling (PTC) |
| :--- | :--- | :--- |
| **LLM Inference Turns** | Can approach $O(N)$ when calls are emitted serially | **Typically 2** for one successful program plus the final answer |
| **Domain Tool Calls** | $O(N)$ | $O(N)$ |
| **Execution Time** | Includes repeated provider waits | Removes intermediate provider waits; host-tool time remains |
| **Token Cost** | Grows with repeated prompt and tool-trace replay | Usually lower because control flow is expressed once as code |
| **Control Flow** | The model chooses the next action across turns | Ordinary JavaScript controls the generated program; generation and live state remain nondeterministic |
| **Security Boundary** | Per-call schema and permission checks | QuickJS capability boundary plus the same per-call schema and permission checks |

The important optimization is not “one database operation instead of N.” It is **one compact orchestration program instead of repeatedly asking the model what to do next**.

---

## 5. Key Takeaways for AI Engineers

1. **Use Code for Data-Dependent Iteration:** When later actions depend on a live result set, a short generated program can express loops, filtering, branching, and counting more compactly than repeated model turns.
2. **Combine Code Execution with Narrow Domain Capabilities:** Do not run model-generated code in the host application environment. Use an isolated runtime and expose only explicit tools with schema validation, execution limits, and bounded outputs.
3. **Bridge, Don't Bypass:** Programmatically invoked tools must preserve the same approval, destructiveness, validation, audit, and undo policies as direct tool calls.

---

*Written based on the architecture of [Yolo](./agent-architecture-interview-guide.en.md), an AI-native desktop productivity application.*
