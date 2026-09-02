# Yolo AI Agent — Interview Demo

This is the short version for the interview. Draw only these two diagrams.
The diagram labels are in English; the speaking script is in Japanese.

## Diagram 1 — Input assembly and the Agent Loop

```mermaid
flowchart TD
  USER["User message"]
  STORE["assistantStore"]

  subgraph INPUT["Pre-turn input assembly"]
    LIVE["Live snapshot<br/>tasks + settings"]
    HISTORY["History + conversations"]
    RETRO["Deterministic retrospective insights"]
    MEMORY["Active memories + skills"]
    RANK["Deterministic TypeScript ranking"]
    CONTEXT["AssistantContext"]
    PROMPT["System prompt<br/>Soul + profile + tools + permission + context"]

    LIVE --> CONTEXT
    HISTORY --> CONTEXT
    RETRO --> CONTEXT
    MEMORY --> RANK --> CONTEXT
    CONTEXT --> PROMPT
  end

  subgraph LOOP["AI Agent Loop — max 12 steps"]
    OBSERVE["Observe<br/>context + conversation"]
    DECIDE["Decide<br/>LLM returns final text or a tool call"]
    VALIDATE["Parse + validate<br/>native call / JSON fallback + Zod"]
    ACT["Act<br/>read / execute / queue write"]
    RESULT["Observe result<br/>append tool result"]

    OBSERVE --> DECIDE --> VALIDATE --> ACT --> RESULT --> OBSERVE
  end

  FINAL["Final reply + ToolCallRecord"]

  USER --> STORE
  STORE --> LIVE
  STORE --> HISTORY
  STORE --> RETRO
  STORE --> MEMORY
  PROMPT --> OBSERVE
  DECIDE -- "final text" --> FINAL
```

### The loop in pseudocode

~~~text
for step = 1..12:
    response = generateChat(context, messages, toolSpecs)

    if response is final text:
        return final answer

    calls = parse native tool calls or JSON fallback
    validate tool name and arguments
    execute reads or execute/queue writes
    append tool results to messages

return a final answer
~~~

### What to say

> YoloのAgentで一番重要なのは、Input AssemblyとAgent Loopです。
> ターンの開始時にassistantStoreが、現在のタスク、設定、会話履歴、
> Retrospectiveの数値、関連するMemoryとSkillを集めます。MemoryとSkillの
> 関連度はLLMに任せず、TypeScriptで決定的にランキングします。
>
> それをAssistantContextとSystem Promptにまとめて、最大12ステップの
> Agent Loopに渡します。Loopでは、LLMがContextを観察して次のToolを
> 決めます。最終回答なら終了し、Tool CallならRegistryとZodで検証して
> 実行します。Tool Resultを会話に追加し、もう一度LLMに返します。
> つまり、Observe、Decide、Act、Observe Resultを目標達成まで繰り返します。

## Diagram 2 — Programmatic Tool Calling and QuickJS Sandbox

```mermaid
flowchart LR
  REQUEST["Multi-step request<br/>Shift all unfinished tasks"]
  LLM["LLM emits<br/>execute_program(code)"]
  VM["QuickJS sandbox<br/>loops + conditions<br/>8s timeout · 300 call cap<br/>no host filesystem / network"]
  BRIDGE["registryBridge<br/>allowlisted AgentTools only"]
  POLICY["Same tool boundary<br/>Zod + Plan/Ask/Auto<br/>destructive check + UndoOp"]
  DOMAIN["AgentTaskStore → taskStore<br/>domain rules"]
  DB[("SQLite")]
  FEEDBACK["Results + logs + call records<br/>back to the Agent Loop"]

  REQUEST --> LLM --> VM --> BRIDGE --> POLICY --> DOMAIN --> DB
  DOMAIN --> FEEDBACK --> LLM
```

### What to say

> 複数タスクを処理する場合、通常のTool CallingではLLMが何度も
> list_tasksやupdate_taskを選択する必要があります。そこで、LLMが
> execute_programというTool Callを返し、その中のJavaScriptをQuickJS
> Sandboxで実行します。
>
> SandboxにはホストのFilesystemやNetworkを渡していません。実行できるのは
> registryBridgeから公開されたAgentToolだけです。そして、Sandbox内の
> Tool Callも、通常のLoopと同じZod、Permission、Destructive Check、
> Undoの経路を通ります。
>
> PTCが減らすのはLLMの推論ステップであって、Domain Operationの数では
> ありません。10個のタスクを更新すれば、内部では10回の更新処理が必要です。
> また、PTCはTransactionではなく、Undoも操作単位のbest-effortです。

## Memory design

> MemoryはAgent Loopの中に直接混ぜず、前後のSide Pathとして設計しています。
> Pre-turnではactive memoryを読み込み、ユーザーの現在の入力に対して
> TypeScriptで関連度を計算し、上位8件のMemoryをPromptに注入します。
>
> Post-turnでは、約1.5秒のDebounced Background Reviewを実行します。
> メインの回答を止めずに、補助LLMが新しい事実をMemory Operationとして抽出し、
> ParserとFold処理で重複、矛盾、Pinned状態を確認してからRepositoryに保存します。
> この処理が失敗しても、現在のAgent Turnは失敗しません。

## One-minute answer

> YoloのAI Agentは、LLMそのものではなく、Input Assembly、Agent Loop、
> Tool Boundary、Domain Layerから構成されるRuntimeです。
>
> ターン開始時にassistantStoreが、Live Task State、履歴、Retrospective、
> 関連MemoryとSkill、Permissionを集めてAssistantContextとSystem Promptを
> 作ります。その後、最大12ステップのLoopで、LLMのTool Callを検証し、
> Toolを実行し、結果をLLMに返します。これがObserve、Decide、Act、
> Observe Resultのサイクルです。
>
> 複数タスクの処理ではProgrammatic Tool Callingを使います。LLMが生成した
> プログラムをQuickJS Sandboxで実行しますが、通常のToolと同じRegistry、
> Zod、Permission、Domain Rule、Undoを通ります。つまり、LLMは推論と
> 意図の提案、Runtimeは実行制御、Domain Layerは正しさ、SQLiteは最終状態を
> 担当しています。

## Do not overstate

- PTC reduces LLM reasoning turns; it does not make bulk writes transactional.
- Memory retrieval is deterministic TypeScript ranking, not vector search.
- Undo is per-operation and best-effort, not a global transaction system.

## Source anchors

- [assistantStore.ts](../src/stores/assistantStore.ts)
- [contextBuilder.ts](../src/services/ai/assistant/contextBuilder.ts)
- [systemPrompt.ts](../src/services/ai/assistant/systemPrompt.ts)
- [toolLoop.ts](../src/services/ai/assistant/toolLoop.ts)
- [memory/retrieve.ts](../src/services/ai/assistant/memory/retrieve.ts)
- [memory/runMemoryReview.ts](../src/services/ai/assistant/memory/runMemoryReview.ts)
- [ptc/sandbox.ts](../src/services/ai/assistant/ptc/sandbox.ts)
- [ptc/registryBridge.ts](../src/services/ai/assistant/ptc/registryBridge.ts)
