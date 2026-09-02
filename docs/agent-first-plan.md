# Yolo Agent-First Plan

An engineering plan for making the agent the **main surface** of the app rather
than a feature docked beside it. This document is the bridge between
[`ai-architecture.md`](./ai-architecture.md) (what exists today) and
[`ROADMAP.md`](./ROADMAP.md) (where the product is going).

> **Finding.** Yolo does not lack agent *capability*. It lacks the *channels*
> between the agent and the product. Five of the eight layers a modern agent app
> needs are already built and clean — loop harness, tool surface, permissions,
> memory, evals. All the work below lands in the other three: **context
> engineering, presentation & steering, autonomous triggers.**

---

## 1. Where Yolo sits, layer by layer

| # | Layer | Responsibility | Status | Evidence |
|---|---|---|---|---|
| 1 | **Loop harness** | Multi-step think→act→observe, step cap, abort, native + JSON tool protocols | **Have** | `MAX_STEPS = 12`, reads concurrent / writes sequential, abort reaches the side-effect boundary ([toolLoop.ts](../src/services/ai/assistant/toolLoop.ts)) |
| 2 | **Tool surface** | Capability catalog, arg validation, programmatic calling | **Have** | 19 tools + `execute_program` in a QuickJS sandbox; zod validation; bad calls fed back, never thrown ([agentTools/](../src/services/ai/assistant/agentTools), [ptc/](../src/services/ai/assistant/ptc)) |
| 3 | **Permissions & approval** | Read/write tiers, destructiveness, human-in-the-loop, reversible undo | **Have** | `plan`/`ask`/`auto`, per-call `destructiveFor(args)`, `UndoOp` + drift check ([permissions.ts](../src/services/ai/assistant/agentTools/permissions.ts)) |
| 4 | **Memory** | Durable facts + reusable procedures, deterministic recall | **Have** | Ranking in TS, LLM only extracts, archive-not-delete, no embedding dependency ([memory/](../src/services/ai/assistant/memory), [skills/](../src/services/ai/assistant/skills)) |
| 5 | **Context engineering** | What is assembled per turn, how long sessions compact | **Have** *(M3)* | Three-segment `CompactedContext` — pinned / rolling summary / verbatim — on the aux lane, watermarked, degrading to truncation ([compaction.ts](../src/services/ai/assistant/compaction.ts), [runContextSummary.ts](../src/services/ai/assistant/runContextSummary.ts)) |
| 6 | **Presentation & steering** | Agent actions visible in final form; redirect mid-run | **Partial** *(M1–M2)* | The agent drives the canvas ([viewIntent.ts](../src/services/ai/assistant/viewIntent.ts)) and proposals render as ghost rows ([pendingOverlay.ts](../src/services/ai/assistant/pendingOverlay.ts)). Mid-run redirect is still missing — a running turn can be stopped but not steered (W8) |
| 7 | **Autonomous triggers** | Acting on time/events without being asked | **Partial** | Only the once-daily debrief gate ([debriefRunner.ts](../src/services/ai/debriefRunner.ts)); no general trigger layer yet (W7, in progress) |
| 8 | **Evals & observability** | Behavioral regression tests, cost/step/failure visibility | **Have** | Eval harness + content-free telemetry ring buffer ([eval/](../src/services/ai/assistant/eval), [telemetry.ts](../src/services/ai/assistant/telemetry.ts)) |

Layers 1–4 and 8 were already assets and were not reworked. The plan targeted 5, 6, 7;
5 is now closed, 6 is closed except mid-run steering, and 7 is the remaining gap.

---

## 2. The four new objects

Each is **pure data + pure functions**, adds zero tokens to any prompt, and is unit
testable. That constraint is what keeps the existing invariant intact: *numbers
and decisions are computed deterministically in TypeScript; the LLM only narrates.*

### 2.1 `ViewIntent` — the agent's second output channel

The agent can currently emit text and tool calls. Add a third thing: **where the
canvas should be looking** when the turn ends. Crucially it is **not asked of the
model** — it is derived from the tool calls that already happened.

```ts
// src/services/ai/assistant/viewIntent.ts — pure
export type CanvasRoute = "today" | "plan" | "backlog" | "my-day" | "history" | "life";

export type ViewIntent = {
  route: CanvasRoute;
  date?: string;       // YYYY-MM-DD the canvas should show
  highlight: string[]; // task ids to flash
  reason: string;      // announced via aria-live, e.g. "moved 3 tasks to 2026-08-20"
};

export function viewIntentFor(
  calls: ToolCallRecord[],
  ctx: AssistantContext
): ViewIntent | null;
```

Rules: writes outrank reads, last write wins. `update_task` with a `due_date`
other than today → Plan at that date; `move_to_backlog` → Backlog;
`get_calibration` / `daily_summary` → My Day; `recall` → History; lifecycle calls
→ Today. **Returning `null` must be a first-class outcome** — a canvas that jumps
for no reason is worse than one that stays put.

Suppress auto-steering for 60s after the user changes the canvas by hand. Never
take the wheel from someone who is reading something.

### 2.2 `PendingOverlay` — proposals previewed in final form

A pending `ToolCallRecord` already carries complete, validated arguments. Project
it onto the task list so the canvas can render *what applying would look like*,
instead of asking the user to approve arguments they have to decode.

```ts
// src/services/ai/assistant/pendingOverlay.ts — pure
export type OverlayRow =
  | { kind: "created"; task: Task; callId: string }
  | { kind: "updated"; task: Task; before: Task; changed: (keyof Task)[]; callId: string }
  | { kind: "removed"; task: Task; callId: string };

export function projectPending(
  tasks: Task[],
  calls: ToolCallRecord[]
): { rows: OverlayRow[]; byDate: Map<string, OverlayRow[]> };
```

Highest visual payoff, lowest technical risk in the whole plan: it touches
neither the runner nor the permission gate. `changed` tells the UI which field to
emphasize.

### 2.3 `AgentTrigger` — working without being asked

Reuses the shape `shouldRunAutoDebrief` already proved: a **pure gate** decides
whether to fire; side effects stay outside it.

```ts
// src/services/ai/assistant/triggers/types.ts
export type TriggerId =
  | "morning_brief"    // first open of the day
  | "overrun"          // running timer past 1.5× its estimate
  | "idle_drift"       // open tasks, no timer, 45 min
  | "rollover"         // new day with unfinished work behind
  | "evening_debrief";

export type TriggerDecision =
  | { fire: false; why: string }
  | {
      fire: true;
      prompt: string;
      label: string;
      dedupeKey: string;
      ceiling: PermissionLevel;
    };

export type AgentTrigger = {
  id: TriggerId;
  evaluate(ctx: TriggerContext): TriggerDecision;
};
```

**Hard rule:** a triggered run's permission ceiling is always `ask`, even when the
user's global level is `auto`. When you did not speak, the agent proposes; it does
not write. This is not exposed as a setting (see invariant 11).

### 2.4 `CompactedContext` — required once the thread carries a whole day

Today's head-truncation drops the *oldest* content first, which is exactly the
morning briefing and the decisions made earlier in the day. Replace it with three
segments:

```ts
// src/services/ai/assistant/conversationState.ts (v2)
export type CompactedContext = {
  pinned: string;         // today's state block — recomputed every turn, never summarized
  summary: string | null; // rolling summary of older turns (aux model, watermarked)
  verbatim: ChatTurn[];   // most recent turns, verbatim, under budget
};

export function planContext(
  messages: ChatMessage[],
  budget: number
): { keep: ChatMessage[]; toSummarize: ChatMessage[] };
```

The summary runs on the existing aux lane (`assistantMemoryModel`), debounced and
fire-and-forget. **If it is missing or fails, fall back to today's truncation** —
same discipline as memory/skill review: a helper must never block a turn.

### 2.5 One thing already correct — keep it that way

[`systemPrompt.ts`](../src/services/ai/assistant/systemPrompt.ts) composes Soul →
profile → tool contract → tool catalog → current context → briefing → memories →
retro. Stable prefix first, volatile last: that is exactly the shape prompt
caching needs. **Do not move `currentTime` or today's tasks earlier during this
work** — it would invalidate the cache on every turn. Locked as invariant 12.

---

## 3. Work items

### W1 — Invert the shell · M1

*Why:* the defining trait of an agent-first app is not "there is a chat box" but
that the conversation owns the main visual weight. Layout only; no behavior change.

- `AppShell` becomes two first-class columns (Thread, Canvas).
- **Remove the `RAIL_OVERLAY_MAX = 1440` float-over degradation.** Narrow windows
  become single-column with a top switcher; a panel must never cover the task list.
- `assistantOpen` defaults to `true`; delete `AssistantLauncher` (the FAB).

**Files:** [AppShell.tsx](../src/components/layout/AppShell.tsx) ·
[App.tsx](../src/App.tsx) · [uiStore.ts](../src/stores/uiStore.ts) ·
`AssistantLauncher.tsx` *(deleted)*

**Accept:** conversation is visible on first paint after a cold start; at 1024px
no interaction produces a panel that covers content.

### W2 — Canvas steering · M1

*Why:* this is where "the agent is the main character" actually comes from — you
speak, the right-hand side follows.

- Add `viewIntentFor()`; the runner calls it after a turn and writes the result to
  `uiStore`; the Canvas subscribes, switches route, flashes highlights.
- A 2-second "agent switched" marker plus an `aria-live` announcement, so a jump
  always carries an explanation.

**Files:** `assistant/viewIntent.ts` *(new)* ·
[assistantRunner.ts](../src/services/ai/assistant/assistantRunner.ts) ·
[uiStore.ts](../src/stores/uiStore.ts) · `layout/Canvas.tsx` *(new)*

**Accept:** `viewIntent.test.ts` covers every rule including the `null` case;
"move X to tomorrow" leaves the canvas on Plan at tomorrow with X highlighted.

### W3 — Ghost diff · M2

*Why:* propose-then-confirm currently asks people to approve something they have
to decode. Rendering the proposal as its result is what makes approval meaningful.

- `projectPending()` drives ghost rows on the canvas: dashed accent border,
  superseded rows struck through.
- Apply / Revert are clickable from both the thread card and the canvas row,
  **through the same handler**.

**Files:** `assistant/pendingOverlay.ts` *(new)* ·
[assistantStore.ts](../src/stores/assistantStore.ts) ·
[TaskList.tsx](../src/components/today/TaskList.tsx) · `components/plan/`

**Accept:** in `plan` mode a four-change proposal renders four ghost rows; after
Apply the rows become solid **without changing position** (same DOM node
transitions).

### W4 — Now bar and the dissolution of Today · M2

*Why:* the running timer is the product's heartbeat, not a pane inside one page.

- Promote `CurrentFocus` / `RestCard` to a globally persistent bar.
- Today's three panes dissolve: Focus → Now bar, Log → Thread, Tasks → the
  Canvas's first tab.
- **Delete the `ResizeObserver` auto-collapse logic in `TodayPage`** — it exists to
  survive the rail squeezing three panes, and has no reason to exist afterward.

**Files:** [CurrentFocus.tsx](../src/components/today/CurrentFocus.tsx) ·
[RestCard.tsx](../src/components/today/RestCard.tsx) ·
[TodayPage.tsx](../src/components/today/TodayPage.tsx) · `layout/NowBar.tsx` *(new)*

**Accept:** the timer is visible and pausable from every canvas tab and every
shell mode; Zen / Rest overlay behavior does not regress.

### W5 — Thread = the day · M3

*Why:* this is what earns the conversation half the screen. Without it, the thread
is just a chat box taking up space.

**Good news:** `task_timeline_events` already records
`started` / `paused` / `resumed` / `completed` / `dropped`. **No new table.** This
is a merged read.

- Define `ThreadItem = Message | TimelineEvent | RestBlock | Briefing | Debrief`,
  merged by timestamp.
- System events render as a single quiet line — present, never competing with the
  conversation.

**Files:** `assistant/threadItems.ts` *(new, pure)* ·
[taskTimelineEventRepository.ts](../src/db/taskTimelineEventRepository.ts) ·
[MessageList.tsx](../src/components/assistant/MessageList.tsx)

**Accept:** completing a task by hand immediately produces a thread entry; with no
API key configured the thread is still a complete day timeline.

### W6 — Context compaction · M3

*Why:* **must ship with W5.** Once the thread carries a full day, 24k
head-truncation cuts the morning briefing and this morning's decisions — the agent
loses its memory of the day mid-afternoon.

- Three-segment `CompactedContext` (§2.4), summary watermarked and cached per
  session.
- System events enter the prompt as a **deterministic aggregate block**, not as
  raw rows.
- Degradation: missing/failed summary → today's truncation path. Never blocks a turn.

**Files:** [conversationState.ts](../src/services/ai/assistant/conversationState.ts) ·
`assistant/compaction.ts` *(new)* ·
[assistantSessionRepository.ts](../src/db/assistantSessionRepository.ts) *(summary + watermark)*

**Accept:** a synthetic 200-turn session still honors a constraint set in the
morning; per-turn prompt size stays within budget.

### W7 — Trigger layer · M4

*Why:* something that only works when called is a tool. Something that speaks up
at the right moment is a partner. For a time product this is the largest
agent-native differentiator available.

- Five pure gates (§2.3) plus a run lane: execute a normal turn with
  `origin: "trigger"`; the result lands in the current session as an
  agent-initiated message.
- `dedupeKey` plus a daily cap prevent nagging.

**Constraints:** permission ceiling is always `ask`; during Zen / Rest a trigger
may write to the thread but must not raise a notification; each trigger is
individually switchable in Settings.

**Files:** `assistant/triggers/*.ts` *(new)* · `hooks/useAgentTriggers.ts` *(new)* ·
[debriefRunner.ts](../src/services/ai/debriefRunner.ts) *(folded in)*

**Accept:** gates are 100% pure and unit-tested; at most N unprompted messages per
day (configurable, default 3); with all triggers off, behavior is identical to today.

### W8 — Mid-run steering · M4

*Why:* today a running turn can only be stopped. The modern baseline is
**redirect without losing progress** — especially when a turn can run 12 steps.

- `toolLoop` gains `onCheckInterrupt?: () => string | null`, consulted **only at
  step boundaries**; queued text is injected as a user turn and recorded as a
  `steered` step.
- The composer stays enabled during a run; Enter queues.

**Safety:** never inject mid-write. Already-executed writes stay executed (Revert
is the escape hatch) — no fake rollback.

**Files:** [toolLoop.ts](../src/services/ai/assistant/toolLoop.ts) ·
[assistantStore.ts](../src/stores/assistantStore.ts) ·
[Composer.tsx](../src/components/assistant/Composer.tsx)

**Accept:** interrupting a multi-step turn at step 3 changes subsequent steps
while the first three results survive.

### W9 — MCP client · M5

*Why:* Yolo is already an MCP **server**. Becoming a **client** is what lets the
agent see a real calendar, Linear, GitHub — "reschedule today around my actual
meetings" is impossible today. Strategically the highest-return item.

- Connect user-configured MCP servers; namespace their tools (`cal__list_events`)
  into the registry.
- Permission mapping reads MCP's own `readOnlyHint` / `destructiveHint`
  annotations — **the same semantics the existing gate already speaks.**

**Real cost:** stdio servers need process management on the Rust side (shell
capability + `capabilities/default.json` allowlist). That, not the TypeScript, is
the bulk of the work. **Ship HTTP transport only first** to validate the value,
then add stdio.

**Files:** `services/mcp/client.ts` *(new)* ·
[registry.ts](../src/services/ai/assistant/agentTools/registry.ts) ·
`src-tauri/src/mcp.rs` *(new)* · [capabilities/default.json](../src-tauri/capabilities/default.json)

**Accept:** a read-only HTTP MCP server's tools appear in the catalog, get called,
and their results reach the thread; external write tools default to a confirmation
card; with nothing configured, behavior is identical to today.

### W10 — Cost governance and eval coverage · throughout

*Why:* the trigger layer plus thread-as-day meaningfully increase call volume.
Without cost work shipped alongside, the first month's bill teaches the user to
turn the agent off.

- Generalize `assistantMemoryModel` into a shared **aux lane** used by memory
  review, skill review, compaction summaries, and trigger classification.
- Telemetry gains token estimates and grouping by `origin` (`user` / `trigger`);
  Settings surfaces "agent runs today".
- Eval harness gains four suites: steering-map correctness, overlay projection,
  trigger gates, constraint retention across compaction. **Run before merging each
  milestone.**

**Files:** [telemetry.ts](../src/services/ai/assistant/telemetry.ts) ·
[eval/](../src/services/ai/assistant/eval) ·
[SettingsPage.tsx](../src/components/settings/SettingsPage.tsx)

---

## 4. Milestones

Each is independently shippable.

Status as of 2026-08-20: **M1, M2, and M3 have landed** in the working tree
(uncommitted). Invariants 9, 10, 12, and 13 are merged into
[`ai-architecture.md`](./ai-architecture.md) §8; invariant 11 lands with W7.
**Correction after the first hands-on look (2026-08-29):** M1–M4 shipped the
mechanisms but not the information architecture meant to make room for them, so
the app carried two IAs at once and the shell read as a regression. Fixed by
separating the agent's *reach* from its *surface* — see invariant 14. The Now bar
became the shell's single top strip (it had been stacked above the old one,
costing 44px of chrome and the window's drag region), the Thread now starts
collapsed behind an always-present `AgentBar`, and trigger defaults follow the
three beats. The navigation remap cut from W1 is now done too: the sidebar names
the product's rhythm — **Today · Plan · Review** — and the pages inside a beat are
its tabs. Route ids are unchanged, so every deep link still lands; a member route
simply lights the beat that owns it (`AppShell.nav.test.tsx` guards that, and the
`ROUTE_IDS` guard now covers members). Narrow windows land on the canvas for the
same reason wide ones start with the Thread collapsed.

Hands-on verification inside Tauri is still outstanding — everything so far is
checked by unit tests and type-checking only.

| Milestone | Theme | Items | Status | Acceptance |
|---|---|---|---|---|
| **M1** | Narrative inversion | W1, W2 | **shipped** | Conversation on first paint; a scheduling request leaves the canvas on the right page with the right task highlighted; no overlay occlusion at narrow widths |
| **M2** | Trust | W3, W4 | **shipped** | Proposals render in final form and apply in place; the timer is visible everywhere |
| **M3** | Legitimacy | W5, W6 | **shipped** | Manual actions enter the thread instantly; a 200-turn session retains morning constraints; no-key mode still yields a full timeline |
| **M4** | Initiative | W7, W8 | in progress | ≤3 unprompted messages/day, all proposals not writes; interrupting at step 3 changes behavior |
| **M5** | The outside world | W9 | not started | External read tools usable and visible in the thread; external writes gated; unconfigured = unchanged |

W10 runs throughout — extend evals and telemetry with each milestone rather than
retrofitting at the end.

M1 is the cheapest way to judge the direction (pure layout + one pure function
with full unit tests). M2 is the shortest path to proving the value.

---

## 5. New invariants

To be merged into [`ai-architecture.md`](./ai-architecture.md) §8 as items 9–13.

9. **View intent is derived from tool calls, never declared by the model.** Same
   root as "deterministic math, narrated by the LLM": zero tokens, zero
   hallucination, unit-testable.
10. **Unconfirmed writes exist only as a projection.** The overlay never touches
    the database; Apply is the single path to persistence. Ghost rows and real
    data must stay strictly layered or revert semantics rot.
11. **Agent-initiated runs are capped at `ask`.** No setting raises this. An
    automatic write while the user is absent is a one-way door on trust.
12. **The system prompt's stable prefix ordering is fixed.** Volatile content is
    appended at the tail only. This is the precondition for prompt caching.
13. **Compaction never blocks a turn.** A missing summary degrades to truncation —
    the same discipline as memory and skill review.

---

## 6. Non-goals

- **No multi-agent orchestration.** The memory/skill review passes are already the
  correct "auxiliary lane" shape. True sub-agent orchestration adds failure modes
  with no identifiable benefit for single-user desktop time management.
- **No embeddings or vector store.** The BYO-key, no-new-provider-dependency
  invariant stands. Deterministic TS ranking is sufficient at a personal task
  library's scale, and it is explainable and testable.
- **No hosted inference.** BYO-key is architectural bedrock; "your model, your
  key" is a product fact. Changing it is a different project.
- **The agent must not become a required path.** The canvas stays directly
  operable throughout. Test: with the agent disabled the product still works (time
  records still accrue) but is *noticeably dumber*. If disabling it changes
  nothing, it is still an accessory.
