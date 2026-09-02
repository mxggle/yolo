# Yolo AI — Architecture & Feature Reference

A technical reference for everything AI in Yolo: the in-app **assistant**, the
end-of-day **debrief**, the **retrospective** analytics that feed both, and the
external **MCP server**. For the user-facing how-to, see
[`assistant-guide.md`](./assistant-guide.md); this document is the engineering map.

> **Product framing.** Yolo is an *AI-native* productivity app — the throughline
> is "make your time count": plan the day, run one focus, review the truth. The
> assistant's job is to *operate the user's data on command*, not to be a
> read-only chatbot. (Local-first/privacy is explicitly **not** a selling point;
> on-device storage is an implementation detail.)

---

## 1. The four AI surfaces

| Surface | Where | What it does | Entry point |
|---|---|---|---|
| **Assistant** | In-app side panel (`✨`, `⌘/Ctrl+J`) | Conversational agent that reads context and **acts on tasks** (create, edit, categorize, reschedule, complete, start, drop) | `src/services/ai/assistant/` |
| **Focus Debrief** | My Day page + auto-scheduler | One-shot end-of-day narrative ("where the time went / estimate vs reality / one change for tomorrow") | `src/services/ai/debriefService.ts`, `debriefRunner.ts` |
| **Retrospective Intelligence** | Pure analytics (no LLM) | Deterministic calibration / slip / weekly-review numbers, injected into the assistant prompt | `src/services/retrospect/` |
| **MCP Server** | External (Claude Desktop, Cursor, …) | Lets *other* agents read **and manage** the same `yolo.db` over the Model Context Protocol | `mcp/` |

All four share one **provider layer** (`src/services/ai/providers.ts`) and one
principle: **numbers are computed deterministically in TypeScript and only
*narrated* by the LLM** — the model is never asked to do math on raw rows.

---

## 2. Provider layer (bring-your-own-key)

The user supplies their own API key; there is no Yolo-hosted inference.

- **Provider catalog:** one table
  ([providerCatalog.ts](../src/services/ai/providerCatalog.ts)) holds every
  provider — Claude, OpenAI, Gemini, OpenRouter, DeepSeek, Moonshot, Zhipu,
  Qwen, Groq, Mistral, xAI, Ollama, LM Studio, custom — with its protocol
  `kind`, base URL, default model, key console and whether it needs a key at
  all. Adding an OpenAI-compatible vendor is a single entry: the builders switch
  on `kind`, never on the provider id.
- **Model discovery:** [modelDirectory.ts](../src/services/ai/modelDirectory.ts)
  fetches the provider's own list (`GET /models`, Gemini filtered to
  `generateContent`) so users pick a model instead of typing an id; a free-typed
  id is still accepted for endpoints that advertise nothing.
- **Auth:** a pasted key, or one-click OAuth (PKCE) where the provider offers it
  — OpenRouter today. The authorization code comes back on a loopback port
  opened by Rust ([oauth.rs](../src-tauri/src/oauth.rs)), which works in dev and
  in the bundled app without registering a URL scheme.
- **Credentials are per provider:** switching providers stashes the outgoing
  one's key/model/base URL and restores the incoming one's
  ([providerProfiles.ts](../src/services/ai/providerProfiles.ts)).
- **Two call shapes**, both pure request-builders + response-parsers:
  - `buildAiRequest` / `generateText` — **one-shot** (system + single prompt). Used by the debrief.
  - `buildChatRequest` / `generateChat` — **multi-turn** (system + message history). Used by the assistant.
- **Transport:** requests go through the **Tauri HTTP plugin**
  (`@tauri-apps/plugin-http`), i.e. from Rust, so provider APIs that reject
  browser-origin requests still work ([chatClient.ts:1](../src/services/ai/chatClient.ts)).
- **Error mapping:** 401/403 → "check your key", 429 → "rate-limited", else a
  generic HTTP error; empty completions throw. Assistant calls stream and every
  request has a composed 60-second deadline plus user cancellation.

```
providerCatalog.ts  PROVIDERS table (id → kind, base URL, default model)
providers.ts        buildAiRequest / buildChatRequest  (pure, per-protocol)
                    parseAiResponse / extractErrorMessage (pure)
aiClient.ts         generateText()  — one-shot,  hasAiKey()
chatClient.ts       generateChat()  — multi-turn
modelDirectory.ts   listModels()    — the picker's options, cached per key
connectionCheck.ts  testConnection()— smallest real turn, for Settings
oauth.ts            connectOpenRouter() — PKCE, loopback callback
```

---

## 3. The Assistant

### 3.1 Request → response pipeline

```
User types in Composer
        │
        ▼
assistantStore.send(text)                         (src/stores/assistantStore.ts)
        │  builds snapshot() from taskStore + settingsStore
        │  loads insights (retrospect) + history (recall) — cached per session
        │  ranks learned memories for this turn
        ▼
runAssistantToolTurn                              (assistant/assistantRunner.ts)
        │
        │  buildAssistantContext(snapshot, insights)   → AssistantContext
        │  buildAssistantSystemPrompt(ctx)             → system string
        │
        │  ┌── loop, up to MAX_STEPS (12) ────────────────────────┐
        │  │  generateChat(system, messages)                       │
        │  │  parseToolCalls(raw):                                 │
        │  │    • { tool_calls:[…] } → validate args with zod      │
        │  │                           execute or queue writes     │
        │  │                           feed tool results back      │
        │  │    • else              → final Markdown answer        │
        │  └───────────────────────────────────────────────────────┘
        ▼
assistant message stored with ToolCallRecord[]; taskStore.refresh()
        ▼
MessageRow renders reply + ToolCallCard rows (Done / pending / failed / reverted)
```

### 3.2 Tool registry and permission levels

The assistant now has one general tool surface under
[`agentTools/`](../src/services/ai/assistant/agentTools/). Each `AgentTool` has a
name, read/write category, destructive flag, zod parameter schema, prompt hint,
and an `execute()` function over `AgentTaskStore`.

Current tools:

| Category | Tools |
|---|---|
| Read | `list_tasks`, `get_task`, `search_tasks`, `list_categories`, `get_calibration`, `find_free_slots`, `recall`, `recall_conversations`, `daily_summary`, `clarify` |
| Write | `create_task`, `update_task`, `start_task`, `pause_task`, `complete_task`, `move_to_backlog`, `drop_task` |
| Meta | `execute_program` (programmatic tool calling — see §3.9), `clarify` (ask one question instead of guessing) |

`find_free_slots` is pure deterministic schedule math (open gaps in today's plan
that fit a block); like all numbers it is computed in TS and only narrated.
`create_task` defaults a new task to **today** (matching the MCP `add_task`); pass
`due_date: null` for the backlog. `update_task` routes any `status` change through
the dedicated lifecycle methods (`complete/drop/start/pause`) so timers close and
`completed_at`/`dropped_at` stay consistent — it is not a raw status write.

The model may emit:

```json
{"tool_calls":[{"name":"update_task","args":{"task_id":"t1","planned_start_time":"09:30"}}]}
```

`ToolExecutor` is the single validation/permission/execution boundary used by
direct calls, PTC host calls, and confirmation-card Apply. `runToolLoop` schedules
reads concurrently and writes sequentially through it. Invalid tools/args are fed back as
tool-result errors; one bad call does not crash the turn. Write calls are gated by
the user's **Assistant autonomy** setting (`PermissionLevel`):

| Level | Behavior |
|---|---|
| `plan` | Reads run; every write is queued as a pending card. |
| `ask` | Reads run; every write is queued as a pending card. |
| `auto` | Fully reversible single-entity writes execute immediately; destructive or incomplete-undo lifecycle writes are queued for confirmation. |

Destructiveness is per-call, not just per-tool: a tool may expose `destructiveFor(args)`
so that, e.g., `update_task` with `status: "dropped"` is gated exactly like `drop_task`
instead of slipping through `auto` mode. The JSON loop and the PTC sandbox share the
same `isDestructive` / `needsConfirm` gate. `start_task`, `pause_task`,
`complete_task`, and `move_to_backlog` currently require a card in Auto because
they can touch focus entries/timeline rows and do not yet expose a composite undo.

All write results are stored as `ToolCallRecord`s with status
`executed` / `pending` / `failed` / `reverted` / `dismissed`.

### 3.3 Undo and drift protection

Write tools return an inverse `UndoOp`:

- created tasks return `{ kind: "delete_task", taskId }`;
- ordinary field edits return `{ kind: "restore_task", taskId, before }`. The
  `before` snapshot includes the lifecycle timestamps (`completed_at`/`dropped_at`)
  so reverting a done/dropped task clears its stamp instead of leaving it stale.
  Lifecycle operations do not advertise Undo until every affected task, time
  entry, and timeline event can be reversed together; they require confirmation instead.

Executed reversible calls render with a **Revert** control. Reverting checks
`expectedUpdatedAt`; if the task changed since the assistant edit, the user must
confirm before the older snapshot is restored. Undo is session/persistence scoped
to the stored assistant message; it is not a global history system.

### 3.4 Context assembled each turn

`buildAssistantContext` ([contextBuilder.ts](../src/services/ai/assistant/contextBuilder.ts))
maps the live `taskStore` snapshot into an `AssistantContext`:

- `today` (the **selected** date the user is viewing), categories, today's tasks,
  capped backlog (`BACKLOG_CAP = 30`), and `allTaskRefs` (id+title for **every**
  task, used to validate ids).
- `briefing` — a deterministic `DayBriefing` (scheduled minutes vs target,
  open/done counts, overcommit) computed in
  [dayBriefing.ts](../src/services/ai/assistant/dayBriefing.ts).
- `profile` — the user's free-text "About me" (`assistantProfile`), when set.
- `retro` — `RetrospectiveInsights`, **only when `hasData`** (additive: no history
  → prompt unchanged).
- `learnedMemories` — the top-ranked active memories for the current turn.
- `permissionLevel` — the autonomy mode shown to the model.
- `plannedStartTime` / `plannedEndTime` for today's and backlog tasks so schedule
  edits can operate on real planned times.

### 3.5 System prompt & the Soul

`buildAssistantSystemPrompt` ([systemPrompt.ts](../src/services/ai/assistant/systemPrompt.ts))
composes, in order:

1. **Soul block** ([soul.ts](../src/services/ai/assistant/soul.ts)) — a product
   preamble (name + the agent contract) followed by either the user's custom `assistantSoul`
   markdown or the shipped `DEFAULT_SOUL` (a "capable operating partner" identity).
2. Optional **About-the-user** profile.
3. The **tool-call contract** (`{ tool_calls:[...] }`) and final-answer rule
   (plain Markdown, no legacy action JSON).
4. The generated tool catalog from `renderToolCatalog()`.
5. **Current context** (date, categories, tasks, backlog).
6. Optional **day briefing**, **learned memories**, and **retrospective** facts.

The prompt includes the honesty rule: `create_task` is only for genuinely new
work the user wants tracked. If the request is unsupported, the assistant must
say so rather than fabricating a task.

### 3.6 State & persistence

`assistantStore` (Zustand) holds `messages`, `status` (`idle`/`thinking`/`error`),
live `steps`, and session-cached `insights`/`history`. Messages persist via
`assistantMessageRepository` (last `HISTORY_LIMIT = 40` restored on launch).
The existing `assistant_messages.actions` JSON column now stores `toolCalls`.
Apply/Revert/Dismiss transitions update that JSON immediately, so approval state
survives restart.
Legacy action-shaped payloads are ignored on hydrate. **Restored pending tool
calls are downgraded to `dismissed`** because they reference a day state that
may have changed
(`restoreHistoryActions`).

### 3.7 UI components (`src/components/assistant/`)

`AssistantPanel` (Radix dialog, framer-motion slide-in) → `BriefingBanner`
(deterministic day glance) + `MessageList` → `MessageRow` → `ToolCallCard`
(Apply / Revert / Done / Failed / Dismissed); `Composer` for input; `EmptyState`
for first-run prompts. Settings → AI includes the **Assistant autonomy** segmented
control (`Plan` / `Ask` / `Auto`).

### 3.8 Self-curated memory (the learning loop)

Ported from the Hermes Agent learning loop
([spec](./superpowers/specs/2026-06-23-assistant-self-curated-memory-design.md)). The
assistant learns durable facts about the user from conversations and recalls the relevant
ones each turn. Code lives in [`assistant/memory/`](../src/services/ai/assistant/memory)
(pure cores) plus [`assistantMemoryRepository`](../src/db/assistantMemoryRepository.ts) and
the `assistant_memory` table.

- **Pre-turn (recall):** when `assistantMemoryEnabled` is on, `assistantStore` loads active memories (session-cached like
  insights), `rankMemories` picks the top-`MEMORY_INJECT_K` (8) for the user's message —
  deterministically in TS, like the read tools — and they ride into the prompt via
  `AssistantContext.learnedMemories` → `renderMemoryBlock`. The block sits beside the static
  "About me"; both are kept (additive: no memories ⇒ prompt byte-identical to before).
- When the toggle is off, neither memories nor learned skills enter the prompt.
- **Post-turn (review):** after the turn settles, a **debounced**
  (`MEMORY_REVIEW_DEBOUNCE_MS = 1500`) background pass runs — but only if
  `assistantMemoryEnabled` and `reviewGate.shouldReview` passes (skips trivial acks).
  `runMemoryReview` makes **one** aux LLM call on the configurable `assistantMemoryModel`
  (empty ⇒ the main `aiModel`), parses a JSON `MemoryOp[]` (`reviewParser`, invalid dropped),
  folds them (`applyOps`: dedup → usage bump, contradiction → update/archive, pinned
  protected, **archive-not-delete**), and persists. Fire-and-forget — it never blocks or
  breaks a turn.
- **Viewer:** `MemoryManager` (Settings → AI) lists / edits / pins / forgets memories, with a
  "Forgotten" (archived) list to restore.

Invariants: deterministic retrieval (the LLM only *extracts/narrates*, never ranks);
validation drops-never-throws; BYO-key with **no new provider dependency** (no embeddings,
no FTS5).

### 3.9 Programmatic tool calling (PTC, Hermes L2)

For multi-step / bulk / conditional work, the model can emit one `execute_program`
call whose `code` is a small JavaScript program that calls the other tools as async
functions and loops/branches over the results (e.g. *"shift every task 30 min"* →
`const t = await list_tasks(...); for (...) await update_task(...)`). The program runs
in a sandboxed QuickJS VM ([`ptc/sandbox.ts`](../src/services/ai/assistant/ptc/sandbox.ts),
`quickjs-emscripten`): wall-clock timeout, max-call cap, source/output/heap/stack
budgets, `AbortSignal` propagated to host calls, **no host
network/filesystem access**. [`ptc/registryBridge.ts`](../src/services/ai/assistant/ptc/registryBridge.ts)
adapts the live registry into sandbox host functions so **writes obey the same permission
gate and records** as direct calls; deferred writes return a
"queued" sentinel so the program can continue. `runToolLoop` feeds the program's return
value, bounded logs, and per-call results back to the model. A timeout reports
`partialEffects` when a host call already started; it never claims transactionality.
If the WASM fails to load, the loop
degrades gracefully (captured error → the model falls back to one-call-at-a-time JSON).

### 3.10 Learned skills (the procedural-memory pillar)

Ported alongside memory: the assistant extracts reusable **skills** from genuinely
multi-step turns and recalls relevant ones each turn. Pure cores live in
[`assistant/skills/`](../src/services/ai/assistant/skills) (rank / render / gate / extract /
parse / applyOps — mirroring `memory/`), with [`assistantSkillRepository`](../src/db/assistantSkillRepository.ts)
and the `assistant_skills` table. Pre-turn: `rankSkills` injects the top-K into the prompt
(additive — empty when none). Post-turn: a debounced, gated, fire-and-forget `runSkillReview`
makes one aux LLM call, parses `SkillOp[]`, folds (dedup → usage bump, pinned protected,
archive-not-delete), and persists. Shares the `assistantMemoryEnabled` learning-loop toggle.

### 3.11 Clarify + cross-session recall

`clarify` lets the agent ask **one** focused question (with optional suggested options)
instead of guessing on an ambiguous request — it ends the turn until the user replies, with
no write side effects. `recall_conversations` searches prior assistant conversations
(persisted in `assistant_messages`, capped window, deterministic keyword rank in TS) so the
agent can answer *"like we discussed before"* across sessions.

---

## 4. Focus Debrief

A separate, **one-shot** AI surface (not part of the assistant loop).

- **Prompt** ([debriefService.ts](../src/services/ai/debriefService.ts)): a fixed
  three-section structure (`Where the time went` / `Estimate vs reality` / `One
  change for tomorrow`), &lt;180 words, output language driven by `aiLanguage`.
  The prompt is built from `TodayStats` + tasks + focus sessions (with stop-notes).
- **Determinism & caching:** temperature 0.2; `debriefInputHash` (djb2) fingerprints
  *exactly* what the model sees, so the My Day page can tell whether regenerating
  would produce anything new. Saved via `debriefRepository`.
- **Auto-scheduler:** the schedule is now one of the five trigger gates
  ([eveningDebrief.ts](../src/services/ai/assistant/triggers/eveningDebrief.ts)) —
  fire once per day, at/after `debriefAutoTime`, only with a key, entries, and
  not already generated. `debriefRunner.runTodayDebrief` remains the effect it
  fires; `debriefAutoEnabled` still owns whether it runs at all.

---

## 5. Retrospective Intelligence (no LLM)

Pure functions over time entries + tasks, orchestrated by
`buildRetrospectiveInsights` ([retrospect/index.ts](../src/services/retrospect/index.ts))
over a **30-day window**:

- **Calibration** (`calibration.ts`) — estimate-vs-actual ratio, overall and per
  category, with `low`/`ok` confidence by sample size.
- **Slips** (`slips.ts`) — overdue / lingering / dropped tasks + recurring blocker
  themes.
- **Weekly review** (`weeklyReview.ts`) — this-week vs last-week minutes, top
  category movers, completed/dropped counts.

`loadHistory.ts` is the **only DB-touching file**; everything else is pure and
unit-tested. These insights are injected into the assistant prompt (§3.5) and
power the `get_calibration` read tool — the LLM only *narrates* the numbers.

---

## 6. MCP Server (`mcp/`)

A standalone Model Context Protocol server (better-sqlite3) that lets **external**
agents work on the **same** `yolo.db`. Its session service applies lifecycle writes
inside a transaction and mirrors the app's current rules: one focus at a time,
auto-pause on switch, every resume starts a new time block, short blocks are
preserved, and lifecycle changes append timeline events.

- **Read tools:** `list_tasks`, `get_task`, `list_time_entries`, `daily_summary`, `list_categories`.
- **Write tools:** `add_task`, `update_task`, `start_task`, `pause_task`, `complete_task`, `drop_task`.
- **Read-only mode:** `YOLO_MCP_READONLY=1` unregisters writes and opens the DB read-only.
- Each tool carries MCP annotations (`readOnlyHint`, `destructiveHint`) so clients
  apply their own approval policies. Extension seam: `defineTool` + the `tools/index.ts`
  registry; shared deps via `Context`. See [`mcp/README.md`](../mcp/README.md).

> The MCP server is the strategic "AI-native" surface — the same data model
> exposed to any agent, not just the in-app assistant.

---

## 7. Settings (`src/types/settings.ts`)

| Field | Purpose |
|---|---|
| `aiProvider` / `aiApiKey` / `aiModel` / `aiBaseUrl` | active provider (BYO key) |
| `aiProviderProfiles` | per-provider credentials kept across switches |
| `aiLanguage` | AI output language (empty → model decides) |
| `assistantName` | display name; the Soul answers to it |
| `assistantSoul` | custom identity markdown (empty → `DEFAULT_SOUL`) |
| `assistantProfile` | free-text "About me" read every turn |
| `assistantPermissionLevel` | autonomy level: `plan`, `ask`, or `auto` |
| `assistantMemoryEnabled` / `assistantMemoryModel` | gates both memory/skill recall and post-turn learning; optional review model override |
| `dailyFocusTargetMinutes` | drives the day briefing / overcommit logic (default 240) |
| `debriefAutoEnabled` / `debriefAutoTime` | auto-debrief schedule (default off, 23:00) |

Edited in **Settings → AI** (`src/components/settings/SettingsPage.tsx`).

---

## 8. Invariants & design principles


1. **Deterministic math, narrated by the LLM.** Every number (calibration,
   briefing, stats) is computed in TS. The model never sees raw rows to total.
2. **Additive insight.** With no history, the retrospective block is omitted and
   behavior is unchanged.
3. **User-configured autonomy.** `plan`, `ask`, and `auto` determine whether write
   tools are described only, queued for confirmation, or executed in-loop.
   Destructive writes still require confirmation.
4. **Validation at the boundary.** Bad LLM tool calls or arguments are dropped, never
   thrown — one malformed item can't sink a turn.
5. **Pure cores, thin impure edges.** Request-builders, parsers, the tool
   registry, permission checks, revert logic, and retrospective math are injectable;
   DB/network live at named seams (`chatClient`, `loadHistory`, `*Repository`).
6. **Many small files.** One concern per file; registries make capabilities additive.
7. **Cancellation reaches the side-effect boundary.** Request deadlines and user
   aborts propagate through provider streaming, the tool loop, PTC host calls, and
   the shared executor; writes re-check the signal immediately before mutation.
8. **Telemetry is content-free.** The local ring buffer stores only provider/model,
   permission, duration, step/termination metadata, and aggregate tool statuses —
   never prompts, task content, arguments, API keys, or raw tool results.
9. **View intent is derived from tool calls, never declared by the model.** The
   canvas destination after a turn is computed in TS from the `ToolCallRecord`s that
   already happened ([viewIntent.ts](../src/services/ai/assistant/viewIntent.ts)) —
   same root as invariant 1. It costs the prompt zero tokens, cannot be
   hallucinated, and is unit-testable. `null` ("don't move the canvas") is a
   first-class outcome.
10. **Unconfirmed writes exist only as a projection.** `projectPending`
   ([pendingOverlay.ts](../src/services/ai/assistant/pendingOverlay.ts)) renders what
   *would* happen; it never touches the database, and Apply stays the single path to
   persistence. Projected rows carry `pending:<callId>` ids and empty timestamps so a
   leak into code expecting a stored row fails loudly instead of addressing the wrong
   task. Ghost rows and real data must stay strictly layered or revert semantics rot.
11. **Agent-initiated runs are capped at `ask`.** No setting raises it: an
   automatic write while the user is absent is a one-way door on trust. The five
   pure gates in [`triggers/`](../src/services/ai/assistant/triggers) decide
   *whether* the agent speaks unprompted; `RunOrigin` decides what it may then
   do. Enforcement lives at the executor boundary
   ([origin.ts](../src/services/ai/assistant/agentTools/origin.ts) →
   [executor.ts](../src/services/ai/assistant/agentTools/executor.ts)), not in
   the caller: `origin` rides on `AgentToolDeps`, so every write in the app —
   loop, PTC program, confirmation card — passes one clamp
   (`effectivePermissionLevel`) that reduces `auto` to `ask`, and one that
   refuses `forceExecute` for a run nobody clicked. A triggered run therefore
   queues confirmation cards rather than writing, whatever level the user set.
12. **The system prompt's stable prefix ordering is fixed.** Soul → contract → tool
   catalog first; volatile content (current time, today's tasks, briefing, retro)
   appended at the tail only. This is the precondition for prompt caching — moving
   volatile material earlier makes every turn miss the cache.
14. **Presence follows the product's rhythm, not the agent's importance.** Yolo's
   beat is *plan the day, run one focus, review the truth*, and the middle beat is
   most of the day. The agent's **reach** is permanent — an always-ready input on
   the canvas (`AgentBar`), no launcher, no ceremony — while its **surface** is
   summoned. A docked conversation column charged the most-used surface a third of
   its width for the least-frequent one; that is the shape this invariant exists to
   prevent. The same rule sets trigger defaults: triggers at a day's boundaries
   ship on, triggers that fire inside a focus are opt-in. And it sets navigation:
   the sidebar names the three beats rather than listing pages, so the shell reads
   as a rhythm instead of a file drawer. The rule cuts both ways: promoting the
   running timer to the `NowBar` made it glanceable everywhere but removed the
   middle rung of *glanceable → in a session → immersive*, so Today mounts the
   focus stage (clock face, ambient scene) while a session runs and nothing when
   none does. Reach is permanent; a **stage is earned by state**, not by page.
13. **Compaction never blocks a turn.** The rolling context summary
   ([compaction.ts](../src/services/ai/assistant/compaction.ts),
   [runContextSummary.ts](../src/services/ai/assistant/runContextSummary.ts)) is
   debounced and fire-and-forget on the aux lane; a missing or failed summary degrades
   to plain truncation. Same discipline as memory and skill review — a helper failing
   must never take down the main path.

---

## 9. Extension points

**Add an assistant tool:**
1. Add a focused tool file under
   [`agentTools/`](../src/services/ai/assistant/agentTools/) and export an `AgentTool`.
2. Register it in [`agentTools/registry.ts`](../src/services/ai/assistant/agentTools/registry.ts).
3. For writes, declare destructiveness/Auto-confirmation policy and return an
   `UndoOp` only when the whole mutation can be reversed atomically. The shared
   `ToolExecutor` enforces the policy for JSON-loop, PTC, and confirmation-card calls.
4. If it needs a new store operation, extend `AgentTaskStore` and the real
   `taskStore` adapter.
5. Add unit tests for validation, permission behavior, execution, and prompt catalog text.

**Add an MCP tool:** `defineTool(...)` + register in `mcp/src/tools/index.ts` (mark `writes: true`, honest annotations).

---

## 10. Testing & verification

- **Unit:** `vitest` covers providers, the assistant tool registry, permission
  gating, tool loop, response parsing, the system prompt, the soul, day briefing,
  recall, store/UI wiring, and the whole retrospective layer.
  The MCP server has its own suite under `mcp/test/`.
- **Network/DB are injected** (`ToolLoopDeps.generateChat`, `AgentTaskStore`,
  `AgentToolDeps`), so the loop and tools are tested without a provider or a database.
- **Verify changes with:** `yarn build` (tsc + vite), `yarn test`, and
  `cargo check` inside `src-tauri/` for Rust.

---

## 11. File map

```
src/services/ai/
  providers.ts            per-provider request/response (pure)
  aiClient.ts             generateText (one-shot) + hasAiKey
  chatClient.ts           generateChat (multi-turn)
  languages.ts            AI output language options
  debriefService.ts       debrief prompt + generateDebrief + input hash
  debriefRunner.ts        runDebrief / runTodayDebrief (the debrief effect)
  assistant/
    types.ts              AssistantContext + persisted ChatMessage shape
    contextBuilder.ts     taskStore snapshot → AssistantContext
    soul.ts               product preamble + DEFAULT_SOUL + buildSoulBlock
    systemPrompt.ts       full system prompt composition
    responseParser.ts     parseToolCalls from JSON tool-call envelopes
    toolLoop.ts           JSON tool-call loop, permission gating, MAX_STEPS,
                          step-boundary steering (onCheckInterrupt)
    assistantRunner.ts    context/prompt assembly → runToolLoop
    agentTools/
      types.ts            AgentTool, ToolCallRecord, AgentTaskStore
      registry.ts         AGENT_TOOLS + renderToolCatalog
      permissions.ts      plan/ask/auto write gating
      origin.ts           RunOrigin + the `ask` ceiling for triggered runs
      revert.ts           session undo + drift detection
      *.ts                one read/write tool per file
    triggers/             five pure gates + selection policy (dedupe, daily cap)
    dayBriefing.ts        deterministic day-load snapshot
    recallHistory.ts      reflections window for the recall tool
    briefingSummary.ts    briefing → banner copy

src/services/retrospect/   calibration / slips / weeklyReview / loadHistory / index (pure)
src/stores/assistantStore.ts   orchestration + persistence + memory hooks + revert
src/components/assistant/      panel, message list, tool-call controls, composer, briefing
mcp/                           external MCP server (read + manage yolo.db)
```
