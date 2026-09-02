/**
 * The agent data the page is built from. Everything here mirrors what actually
 * ships in the app: the tool registry under
 * `src/services/ai/assistant/agentTools/`, the three autonomy levels enforced by
 * `permissions.ts`, and the provider catalog in `providerCatalog.ts`.
 */

export type Tone = "read" | "write" | "meta" | "danger" | "answer";

/* ------------------------------------------------------------------ tools */

export type ToolSpec = {
  name: string;
  group: "read" | "write" | "meta";
  blurb: string;
  params: string;
  /** Destructive calls always take a confirmation card, at every autonomy level. */
  destructive?: boolean;
  /** Reversible writes hand back an inverse operation, so Revert is offered. */
  undoable?: boolean;
};

export const TOOLS: ToolSpec[] = [
  { name: "list_tasks", group: "read", blurb: "Today, backlog or all — filtered by status, category or due date.", params: "scope, status, category" },
  { name: "get_task", group: "read", blurb: "One task in full, with planned times and time actually recorded.", params: "task_id" },
  { name: "search_tasks", group: "read", blurb: "Keyword search across every title and description before creating a duplicate.", params: "query" },
  { name: "list_categories", group: "read", blurb: "Every category and project, by name and id.", params: "—" },
  { name: "get_calibration", group: "read", blurb: "Your real estimate-vs-actual ratio, overall or per category.", params: "category" },
  { name: "find_free_slots", group: "read", blurb: "Open gaps in a day that fit a block of N minutes. Pure schedule math.", params: "date, minutes" },
  { name: "daily_summary", group: "read", blurb: "Deterministic day load: focus minutes, per-category split, done vs dropped.", params: "date" },
  { name: "recall", group: "read", blurb: "Search logged reflections for past work, lessons and recurring blockers.", params: "query" },
  { name: "recall_conversations", group: "read", blurb: "Search earlier sessions, so \"like we discussed\" resolves to something real.", params: "query" },

  { name: "create_task", group: "write", blurb: "Add a task with category, estimate, priority and a place in the day.", params: "title, due_date, estimate", undoable: true },
  { name: "update_task", group: "write", blurb: "Edit any field; status changes route through the real lifecycle methods.", params: "task_id, fields", undoable: true },
  { name: "start_task", group: "write", blurb: "Start or resume a focus session — auto-pauses whatever was running.", params: "task_id" },
  { name: "pause_task", group: "write", blurb: "Pause the running session and close the time block honestly.", params: "task_id" },
  { name: "complete_task", group: "write", blurb: "Mark done, stop the clock, save the reflection.", params: "task_id, note" },
  { name: "move_to_backlog", group: "write", blurb: "Pull a task off the day without pretending it was finished.", params: "task_id" },
  { name: "drop_task", group: "write", blurb: "Abandon a task, optionally recording why.", params: "task_id, reason", destructive: true },

  { name: "execute_program", group: "meta", blurb: "Write a small program that calls the other tools in a loop. Runs sandboxed.", params: "code" },
  { name: "clarify", group: "meta", blurb: "Ask one focused question instead of guessing. Ends the turn, changes nothing.", params: "question, options" },
  { name: "revert_changes", group: "meta", blurb: "Undo its own edits from this session, checking nothing drifted first.", params: "scope" }
];

export const TOOL_GROUPS = [
  { id: "read" as const, label: "Read", hint: "Never touch your data" },
  { id: "write" as const, label: "Write", hint: "Gated by autonomy" },
  { id: "meta" as const, label: "Control", hint: "How it thinks and repairs" }
];

/* --------------------------------------------------------------- autonomy */

export type AutonomyId = "plan" | "ask" | "auto";

export type AutonomyLevel = {
  id: AutonomyId;
  label: string;
  hint: string;
  /** How the same request resolves at this level. */
  headline: string;
  body: string;
  outcomes: { label: string; state: "proposed" | "pending" | "executed" | "card"; note: string }[];
};

export const AUTONOMY: AutonomyLevel[] = [
  {
    id: "plan",
    label: "Plan",
    hint: "Proposes changes only",
    headline: "It reads everything, writes nothing.",
    body: "Reads run freely, so the agent can still analyse the whole day. Every write is held as a card you review. Good for the first week, while you learn what it does with your schedule.",
    outcomes: [
      { label: "list_tasks · get_calibration", state: "proposed", note: "ran" },
      { label: "update_task ×3", state: "pending", note: "queued for you" },
      { label: "create_task \"Deck block\"", state: "pending", note: "queued for you" }
    ]
  },
  {
    id: "ask",
    label: "Ask",
    hint: "Confirms each change",
    headline: "Every write stops at a card.",
    body: "Same as Plan in mechanics, different in intent: you expect to approve. The agent finishes its reasoning, stacks the changes it wants, and waits. Apply them all or throw one away.",
    outcomes: [
      { label: "list_tasks · find_free_slots", state: "proposed", note: "ran" },
      { label: "update_task ×3", state: "pending", note: "Apply / Dismiss" },
      { label: "create_task \"Deck block\"", state: "pending", note: "Apply / Dismiss" }
    ]
  },
  {
    id: "auto",
    label: "Auto",
    hint: "Applies reversible changes",
    headline: "Reversible work just happens. Destructive work never does.",
    body: "If a change can be undone atomically, the agent makes it and shows you a Revert button. If it can't — dropping a task, anything that touches a running timer — it still queues a card. The line is drawn per call, not per tool.",
    outcomes: [
      { label: "update_task ×3", state: "executed", note: "done · revert available" },
      { label: "create_task \"Deck block\"", state: "executed", note: "done · revert available" },
      { label: "drop_task \"Old audit\"", state: "card", note: "destructive — card anyway" }
    ]
  }
];

/* -------------------------------------------------------------- providers */

export const PROVIDERS = [
  "Claude", "OpenAI", "Gemini", "OpenRouter", "DeepSeek", "Moonshot (Kimi)",
  "Zhipu (GLM)", "Qwen", "Groq", "Mistral", "xAI (Grok)", "Ollama", "LM Studio", "Any OpenAI-compatible"
];

/* --------------------------------------------------------------- the run */

export type CodeLine = string;

export type RunStep =
  | { kind: "context"; label: string; detail: string; effects?: Effect[] }
  | {
      kind: "tool";
      tone: Extract<Tone, "read" | "write" | "danger">;
      name: string;
      args: string;
      result: string;
      status?: "executed" | "pending";
      undoable?: boolean;
      effects?: Effect[];
    }
  | { kind: "program"; note: string; code: CodeLine[]; calls: string[]; effects?: Effect[] }
  | {
      kind: "card";
      action: string;
      target: string;
      detail: string;
      destructive?: boolean;
      effects?: Effect[];
    }
  | { kind: "answer"; text: string; effects?: Effect[] };

/** A patch applied to the live pane when a step lands. */
export type Effect = {
  id: string;
  group?: string;
  time?: string;
  state?: "idle" | "touched" | "drop" | "done";
  note?: string;
  visible?: boolean;
  metric?: number;
};

export type PaneRow = {
  id: string;
  group: string;
  time: string;
  title: string;
  category: string;
  color: string;
  minutes: number;
  state?: "idle" | "touched" | "drop" | "done";
  note?: string;
  visible?: boolean;
};

export type PaneMetric = {
  id: string;
  label: string;
  value: string;
  /** 0–1, drives the meter width. */
  ratio: number;
  tone: "primary" | "accent" | "amber" | "violet";
  visible?: boolean;
};

export type Scenario = {
  id: string;
  chip: string;
  prompt: string;
  autonomy: AutonomyId;
  pane: {
    title: string;
    caption: string;
    groups: string[];
    rows: PaneRow[];
    metrics?: PaneMetric[];
  };
  steps: RunStep[];
};

const C = {
  design: "#5b8cff",
  strategy: "#f6a94a",
  writing: "#39d8bd",
  meet: "#b07cff",
  dev: "#60a5fa"
};

export const SCENARIOS: Scenario[] = [
  {
    id: "reschedule",
    chip: "Rescue the day",
    prompt: "Move what I didn't finish to tomorrow and protect two hours for the deck.",
    autonomy: "auto",
    pane: {
      title: "Plan",
      caption: "Wed 19 Aug → Thu 20 Aug",
      groups: ["Today", "Tomorrow"],
      rows: [
        { id: "r1", group: "Today", time: "09:00", title: "Ship onboarding redesign", category: "Design", color: C.design, minutes: 120, state: "done" },
        { id: "r2", group: "Today", time: "11:30", title: "Review Q3 metrics deck", category: "Strategy", color: C.strategy, minutes: 45 },
        { id: "r3", group: "Today", time: "14:00", title: "Draft launch email", category: "Writing", color: C.writing, minutes: 60 },
        { id: "r4", group: "Today", time: "16:00", title: "1:1 with Priya", category: "Meetings", color: C.meet, minutes: 30, state: "done" },
        { id: "r5", group: "Today", time: "17:00", title: "Fix billing edge case", category: "Dev", color: C.dev, minutes: 90 },
        { id: "r6", group: "Tomorrow", time: "09:00", title: "Deck block", category: "Strategy", color: C.strategy, minutes: 120, visible: false }
      ]
    },
    steps: [
      {
        kind: "context",
        label: "Reading your day",
        detail: "5 tasks · 5h45m planned against a 4h focus target · 2 already done"
      },
      {
        kind: "tool",
        tone: "read",
        name: "list_tasks",
        args: '{ scope: "today", status: "open" }',
        result: "3 open · 3h15m unfinished"
      },
      {
        kind: "tool",
        tone: "read",
        name: "get_calibration",
        args: '{ category: "Strategy" }',
        result: "Strategy runs 1.6× your estimate · 14 samples"
      },
      {
        kind: "tool",
        tone: "read",
        name: "find_free_slots",
        args: '{ date: "2026-08-20", minutes: 120 }',
        result: "09:00–11:30 open · 13:30–15:00 open"
      },
      {
        kind: "program",
        note: "One program instead of six round-trips.",
        code: [
          'const open = await list_tasks({ scope: "today", status: "open" });',
          'const slots = await find_free_slots({ date: "2026-08-20" });',
          "",
          "for (const [i, task] of open.data.entries()) {",
          '  await update_task({ task_id: task.id, due_date: "2026-08-20",',
          "                      planned_start_time: slots.data[i + 1].start });",
          "}",
          "return `moved ${open.data.length} tasks`;"
        ],
        calls: [
          "list_tasks → 3 rows",
          "find_free_slots → 4 slots",
          "update_task → Review Q3 metrics deck · 13:30",
          "update_task → Draft launch email · 15:00",
          "update_task → Fix billing edge case · 16:15",
          "return \"moved 3 tasks\""
        ],
        effects: [
          { id: "r2", group: "Tomorrow", time: "13:30", state: "touched", note: "moved from today" },
          { id: "r3", group: "Tomorrow", time: "15:00", state: "touched", note: "moved from today" },
          { id: "r5", group: "Tomorrow", time: "16:15", state: "touched", note: "moved from today" }
        ]
      },
      {
        kind: "tool",
        tone: "write",
        name: "create_task",
        args: '{ title: "Deck block", planned: "09:00–11:00", estimate: 120 }',
        result: "created · undo available",
        status: "executed",
        undoable: true,
        effects: [{ id: "r6", visible: true, state: "touched", note: "new · sized from calibration" }]
      },
      {
        kind: "answer",
        text: "Moved your three unfinished tasks into tomorrow's open slots and blocked 09:00–11:00 for the deck. I sized that at two hours, not 45 minutes — Strategy work has been running about 1.6× your estimate. Four changes, all reversible."
      }
    ]
  },

  {
    id: "diagnose",
    chip: "Interrogate the record",
    prompt: "Where are my mornings actually going?",
    autonomy: "auto",
    pane: {
      title: "Readout",
      caption: "Last 30 days · computed in TypeScript",
      groups: [],
      rows: [],
      metrics: [
        { id: "m1", label: "Meetings before noon", value: "41% of morning focus", ratio: 0.41, tone: "violet", visible: false },
        { id: "m2", label: "Deep work before noon", value: "1h04m median", ratio: 0.27, tone: "primary", visible: false },
        { id: "m3", label: "Estimate accuracy · Dev", value: "1.9× over", ratio: 0.9, tone: "amber", visible: false },
        { id: "m4", label: "Estimate accuracy · Writing", value: "1.05× — honest", ratio: 0.52, tone: "accent", visible: false }
      ]
    },
    steps: [
      { kind: "context", label: "Loading 30 days of records", detail: "412 time entries · 96 tasks · 7 categories" },
      {
        kind: "tool",
        tone: "read",
        name: "daily_summary",
        args: '{ range: "last_30_days" }',
        result: "morning focus 2h35m avg · 41% in Meetings",
        effects: [{ id: "m1", visible: true }, { id: "m2", visible: true }]
      },
      {
        kind: "tool",
        tone: "read",
        name: "get_calibration",
        args: "{}",
        result: "Dev 1.9× · Writing 1.05× · Design 1.3×",
        effects: [{ id: "m3", visible: true }, { id: "m4", visible: true }]
      },
      {
        kind: "tool",
        tone: "read",
        name: "recall",
        args: '{ query: "blocked morning" }',
        result: "6 reflections mention \"waiting on review\""
      },
      {
        kind: "answer",
        text: "Your mornings are meetings. 41% of pre-noon focus goes to them, and the deep work that survives averages 64 minutes. The bigger leak is estimation: Dev work takes 1.9× what you plan, so a \"quick fix\" at 11:00 eats lunch. Writing is honest at 1.05× — that's the block worth defending."
      }
    ]
  },

  {
    id: "destructive",
    chip: "Hit the guardrail",
    prompt: "Drop everything in the backlog I haven't touched since June.",
    autonomy: "auto",
    pane: {
      title: "Backlog",
      caption: "24 items · 6 stale",
      groups: ["Stale since June"],
      rows: [
        { id: "b1", group: "Stale since June", time: "Jun 03", title: "Rewrite onboarding emails", category: "Writing", color: C.writing, minutes: 90 },
        { id: "b2", group: "Stale since June", time: "Jun 07", title: "Audit legacy analytics", category: "Dev", color: C.dev, minutes: 180 },
        { id: "b3", group: "Stale since June", time: "Jun 11", title: "Explore pricing page ideas", category: "Design", color: C.design, minutes: 60 },
        { id: "b4", group: "Stale since June", time: "Jun 18", title: "Read competitor teardown", category: "Strategy", color: C.strategy, minutes: 45 },
        { id: "b5", group: "Stale since June", time: "Jun 22", title: "Refactor settings store", category: "Dev", color: C.dev, minutes: 120 },
        { id: "b6", group: "Stale since June", time: "Jun 29", title: "Plan offsite agenda", category: "Meetings", color: C.meet, minutes: 60 }
      ]
    },
    steps: [
      { kind: "context", label: "Autonomy: Auto", detail: "Reversible writes apply on their own. This request is not reversible." },
      {
        kind: "tool",
        tone: "read",
        name: "list_tasks",
        args: '{ scope: "backlog" }',
        result: "24 items · 6 untouched since June"
      },
      {
        kind: "tool",
        tone: "read",
        name: "search_tasks",
        args: '{ query: "June", updated_before: "2026-07-01" }',
        result: "6 matches confirmed",
        effects: [
          { id: "b1", state: "drop" }, { id: "b2", state: "drop" }, { id: "b3", state: "drop" },
          { id: "b4", state: "drop" }, { id: "b5", state: "drop" }, { id: "b6", state: "drop" }
        ]
      },
      {
        kind: "card",
        action: "Drop",
        target: "6 backlog tasks",
        detail: "Rewrite onboarding emails, Audit legacy analytics, +4 more",
        destructive: true
      },
      {
        kind: "answer",
        text: "Six items haven't moved since June. Dropping isn't something I can undo cleanly, so it's a card rather than an action — nothing changes until you press Apply. If you'd rather not lose them, I can archive the two that still have notes attached."
      }
    ]
  }
];
