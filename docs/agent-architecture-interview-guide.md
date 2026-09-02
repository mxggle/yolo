# Yolo Agent 架构 — 面试讲解版

## 先说结论

Yolo 的 Agent 是一个 **ReAct 风格的单 Agent 循环**：模型观察应用上下文，决定调用工具；程序执行工具后把结果交回模型；模型继续判断，直到任务完成并输出最终回答。

它不是一次 LLM 请求，也不是让模型直接改数据库。整个 Agent 分为六层：

```text
交互层        React AssistantDock / Composer / ToolCallCard
控制层        Zustand assistantStore
感知层        contextBuilder + systemPrompt
Agent 运行时   assistantRunner + toolLoop
行动层        agentTools + permissions + AgentTaskStore
领域与数据层   taskStore + repositories + SQLite
```

## 1. 控制层：assistantStore 是总调度器

入口在 `src/stores/assistantStore.ts`。

用户发送消息后，`assistantStore.send()` 不直接请求模型，而是：

1. 保存用户消息和会话。
2. 加载历史统计、工作反思、长期记忆、技能和旧会话。
3. 从 `taskStore` 和 `settingsStore` 拍一个当前状态快照。
4. 创建 `AbortController`，管理停止和流式状态。
5. 调用 `runAssistantToolTurn()` 启动 Agent。
6. Agent 返回后刷新任务、保存工具记录，并异步触发记忆和技能学习。

所以 `assistantStore` 是 Agent 的 application controller：它管理生命周期和状态，但不负责模型推理或具体业务操作。

## 2. 感知层：把应用状态变成 Agent 能理解的世界

`contextBuilder.ts` 构建结构化上下文，包括当前日期、任务、backlog、分类、计划时间、用户资料、权限模式、历史统计、相关记忆和技能。

`systemPrompt.ts` 再把上下文与 Agent Soul、行为规则、工具协议、权限规则和工具目录组合成系统提示词。

这层相当于 Agent 的 perception layer。模型看到的不是原始 SQLite 行，而是已经整理过的任务世界。

## 3. Agent 运行时：核心是有上限的 ReAct 循环

`assistantRunner.ts` 很薄：它构建 context 和 system prompt，然后调用 `runToolLoop()`。

真正的核心在 `toolLoop.ts`：

```text
for 最多 12 步:
  调用 LLM

  如果返回最终文本:
    结束循环

  如果返回工具调用:
    校验工具名和参数
    执行读取工具或处理写入工具
    把工具结果追加到对话
    继续调用 LLM
```

这就是 ReAct：

`Observe → Decide → Act → Observe result → Decide again`

例如模型先调用 `list_tasks`，程序把任务结果交回模型；模型再调用 `update_task`；修改结果再次交回模型；最后模型确认目标完成并生成回答。

读取工具并行执行，写入工具顺序执行。因为查询通常互不依赖，而任务修改顺序可能影响日程冲突和最终状态。

## 4. Provider 层：循环不依赖模型厂商

`providers.ts` 和 `chatClient.ts` 把 OpenAI、Anthropic、Gemini 和兼容接口统一成：

```ts
{
  text: string;
  toolCalls: ParsedToolCall[];
  truncated: boolean;
}
```

OpenAI 的 `tool_calls`、Anthropic 的 `tool_use` 和 Gemini 的 `functionCall` 都转换成统一的 `ParsedToolCall`。所以 `toolLoop` 不需要知道当前使用哪个模型。不支持原生 function calling 时，还有 JSON 工具调用 fallback。

## 5. 行动层：模型只能通过 AgentTool 改变系统

`agentTools/registry.ts` 是能力注册表。每个工具实现统一接口：

```ts
type AgentTool = {
  name: string;
  category: "read" | "write";
  destructive: boolean;
  parameters: ZodSchema;
  execute(args, deps): Promise<ToolResult>;
};
```

一次工具调用经过四个边界：

```text
模型输出
  → registry 检查工具是否存在
  → Zod 检查参数是否合法
  → permissions 决定执行还是等待确认
  → tool.execute() 调用 AgentTaskStore
```

`AgentTaskStore` 是 Agent 和真实业务状态之间的端口。`storeAdapter.ts` 把 Agent 操作转发给 Zustand `taskStore`。

因此工具不会自己写 SQL。实际调用链是：

```text
update_task
  → AgentTaskStore.updateTask()
  → taskStore.updateTask()
  → 日程冲突和业务规则校验
  → taskRepository.updateTask()
  → SQLite
```

这就是最重要的架构边界：**Agent 只能表达意图，领域层决定这个意图能不能落地。**

## 6. 权限和撤销属于 Agent Runtime

`permissions.ts` 在工具执行前判断：

- Plan / Ask：写操作进入 pending 状态，显示确认卡。
- Auto：可撤销写操作立即执行。
- destructive：无论什么模式都等待用户确认。

每个成功写工具还返回 `UndoOp`。新建任务的逆操作是删除；修改任务的逆操作是恢复修改前快照。

工具记录和 assistant message 一起保存。用户点击 Revert 时，系统检查 `updated_at`；如果任务后来又被修改过，就先询问用户，避免撤销覆盖新数据。

## 7. PTC：复杂任务走程序执行分支

需要循环或条件判断时，模型可以调用 `execute_program` 生成 JavaScript。

代码不会进入浏览器或 Node，而是在 `ptc/sandbox.ts` 的 QuickJS VM 中运行。沙箱只暴露 registry 中的工具，并限制超时、调用次数和 AbortSignal。

`ptc/registryBridge.ts` 让沙箱写操作继续经过同一套 Zod、权限和 Undo 逻辑。因此 PTC 只是另一种工具编排方式，不是绕过安全边界的后门。

## 8. 记忆和技能是主循环前后的旁路

- 循环开始前：TypeScript 根据当前消息排序，选出相关 memory 和 skill 放进 prompt。
- 循环结束后：后台辅助模型判断是否新增、更新或归档 memory，以及是否从多步操作中提取可复用 skill。

所以主路径负责执行，旁路负责异步学习。学习失败不会影响当前任务。

## 9. 用真实请求跑完整条架构

用户说：**“把今天没完成的任务移到明天。”**

```text
1. Composer 调用 assistantStore.send()
2. assistantStore 获取任务、日期、权限、历史和记忆
3. assistantRunner 构建 prompt 并启动 toolLoop
4. LLM 调用 list_tasks({ scope: "today" })
5. toolLoop 执行读取工具，把任务列表返回给 LLM
6. LLM 对未完成任务调用 update_task({ task_id, due_date: "tomorrow" })
7. Zod 校验参数，permissions 决定立即执行还是生成确认卡
8. AgentTaskStore → taskStore → repository → SQLite
9. 每次修改生成 ToolCallRecord 和 UndoOp
10. 工具结果返回 LLM，LLM 输出最终总结
11. assistantStore 保存消息并刷新 UI
12. 后台 memory/skill review 判断这次操作是否值得学习
```

这条调用链才是 Yolo Agent 的完整架构。

## 10. MCP Server 的位置

MCP 不是应用内 Agent 的一部分，而是第二个入口：

```text
外部 Agent
  → MCP stdio server
  → MCP tools
  → MCP repositories / sessionService
  → 同一个 yolo.db
```

应用内 Agent 通过 Zustand 和前端业务层操作数据；外部 Agent 通过独立 Node MCP 进程操作数据。两边共享 SQLite，但目前没有完全共享领域代码，这是最明显的架构技术债。

桌面应用每秒检查数据库 change token，发现 MCP 写入后重新加载 Zustand 状态。

## 面试时的 90 秒回答

> Yolo 的 Agent 是一个 ReAct 风格的单 Agent 工具循环。`assistantStore` 负责会话生命周期：收集任务、历史、记忆和权限，然后调用 `assistantRunner`。Runner 构建上下文和系统提示词，再进入最多 12 步的 `toolLoop`。每一步模型要么返回最终答案，要么返回工具调用；程序执行工具后把结果重新交给模型，直到任务完成。
>
> 模型不能直接操作数据库。所有能力都注册成 `AgentTool`，工具调用先经过 registry、Zod 参数校验和权限控制，再通过 `AgentTaskStore` adapter 进入真实的 `taskStore`、repository 和 SQLite。写操作会记录 Undo，破坏性操作必须确认。
>
> 批量和条件操作可以由模型生成 JavaScript，但代码运行在 QuickJS 沙箱中，只能调用同一批白名单工具，所以增加的是编排能力，不是系统权限。记忆和技能作为主循环前后的异步旁路：执行前检索，执行后学习。除此之外还有独立 MCP Server，给外部 Agent 提供同一份数据的工具接口。

## 一句话证明你懂

> 这不是“LLM 调几个 API”，而是 `assistantStore` 管生命周期、`contextBuilder` 管感知、`toolLoop` 管 ReAct 推理、`agentTools` 管能力和权限、`taskStore` 管领域规则、SQLite 管最终状态的分层 Agent Runtime。
