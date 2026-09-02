/**
 * Demo dataset for the browser dev harness.
 *
 * Seeds a plausible three weeks of work so every screen — Today, My Day,
 * Backlog, Plan, Life, History, the assistant — renders with real content
 * instead of empty states. Only runs when the dev database is empty.
 */
import { runExecute } from "./sqlBackend";

const DAY_MS = 86_400_000;

function iso(date: Date): string {
  return date.toISOString();
}

function at(dayOffset: number, hour: number, minute = 0): Date {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  date.setHours(hour, minute, 0, 0);
  return date;
}

/**
 * `HH:mm` a given number of minutes from now, clamped inside today.
 *
 * Planned times have to stay *ahead* of the clock or the reminder scheduler
 * fires on every seeded task at once and buries the app in toasts — which says
 * nothing true about the UI. Clamping (rather than wrapping past midnight)
 * keeps that honest whenever the harness is opened.
 */
function plannedAt(minutesFromNow: number): string {
  const now = new Date();
  const minuteOfDay = Math.min(
    now.getHours() * 60 + now.getMinutes() + minutesFromNow,
    23 * 60 + 30
  );
  const hour = String(Math.floor(minuteOfDay / 60)).padStart(2, "0");
  const minute = String(minuteOfDay % 60).padStart(2, "0");
  return `${hour}:${minute}`;
}

function dateKey(dayOffset: number): string {
  const date = new Date();
  date.setDate(date.getDate() + dayOffset);
  return date.toISOString().slice(0, 10);
}

type SeedTask = {
  id: string;
  title: string;
  description?: string;
  category: string;
  status: "todo" | "doing" | "paused" | "done" | "dropped";
  priority: "low" | "medium" | "high";
  estimate?: number;
  dueOffset?: number;
  plannedStart?: string;
  plannedEnd?: string;
  /** Closed work intervals as `[dayOffset, startHour, startMinute, minutes]`. */
  sessions?: Array<[number, number, number, number]>;
  doneAt?: [number, number, number];
};

const TASKS: SeedTask[] = [
  {
    id: "t-today-1",
    title: "Ship the onboarding rewrite",
    description: "Rewrite the three-step welcome flow and cut the middle screen.",
    category: "development",
    status: "doing",
    priority: "high",
    estimate: 120,
    dueOffset: 0,
    plannedStart: plannedAt(45),
    plannedEnd: plannedAt(165),
    sessions: [[0, 9, 35, 52]]
  },
  {
    id: "t-today-2",
    title: "Review pull requests",
    category: "development",
    status: "todo",
    priority: "medium",
    estimate: 45,
    dueOffset: 0,
    plannedStart: plannedAt(200)
  },
  {
    id: "t-today-3",
    title: "Japanese — N2 grammar drill",
    category: "japanese",
    status: "done",
    priority: "medium",
    estimate: 30,
    dueOffset: 0,
    sessions: [[0, 7, 40, 34]],
    doneAt: [0, 8, 15]
  },
  {
    id: "t-today-4",
    title: "Write the weekly update",
    description: "Two paragraphs, ship it before standup tomorrow.",
    category: "job-hunting",
    status: "paused",
    priority: "high",
    estimate: 40,
    dueOffset: 0,
    sessions: [[0, 11, 45, 18]]
  },
  {
    id: "t-today-5",
    title: "Evening run",
    category: "health",
    status: "todo",
    priority: "low",
    estimate: 40,
    dueOffset: 0,
    plannedStart: plannedAt(260),
    plannedEnd: plannedAt(300)
  },
  {
    id: "t-y-1",
    title: "Refactor the timer store",
    category: "development",
    status: "done",
    priority: "high",
    estimate: 90,
    dueOffset: -1,
    sessions: [
      [-1, 9, 15, 55],
      [-1, 14, 0, 48]
    ],
    doneAt: [-1, 14, 50]
  },
  {
    id: "t-y-2",
    title: "Read: Deep Work, ch. 3",
    category: "reading",
    status: "done",
    priority: "low",
    estimate: 45,
    dueOffset: -1,
    sessions: [[-1, 20, 30, 41]],
    doneAt: [-1, 21, 12]
  },
  {
    id: "t-y-3",
    title: "Inbox zero",
    category: "life",
    status: "dropped",
    priority: "low",
    estimate: 20,
    dueOffset: -1
  },
  {
    id: "t-2-1",
    title: "Portfolio site copy pass",
    category: "job-hunting",
    status: "done",
    priority: "medium",
    estimate: 60,
    dueOffset: -2,
    sessions: [[-2, 10, 5, 74]],
    doneAt: [-2, 11, 20]
  },
  {
    id: "t-3-1",
    title: "English speaking practice",
    category: "english",
    status: "done",
    priority: "medium",
    estimate: 30,
    dueOffset: -3,
    sessions: [[-3, 8, 0, 28]],
    doneAt: [-3, 8, 30]
  },
  {
    id: "t-4-1",
    title: "Migrate the database layer",
    category: "development",
    status: "done",
    priority: "high",
    estimate: 120,
    dueOffset: -4,
    sessions: [
      [-4, 9, 0, 62],
      [-4, 13, 30, 87]
    ],
    doneAt: [-4, 15, 0]
  },
  {
    id: "t-5-1",
    title: "Strength session",
    category: "health",
    status: "done",
    priority: "medium",
    estimate: 50,
    dueOffset: -6,
    sessions: [[-6, 18, 0, 47]],
    doneAt: [-6, 18, 50]
  },
  {
    id: "t-6-1",
    title: "Draft the architecture doc",
    category: "development",
    status: "done",
    priority: "high",
    estimate: 90,
    dueOffset: -8,
    sessions: [[-8, 10, 0, 118]],
    doneAt: [-8, 12, 0]
  },
  {
    id: "t-7-1",
    title: "Interview prep — system design",
    category: "job-hunting",
    status: "done",
    priority: "high",
    estimate: 60,
    dueOffset: -11,
    sessions: [[-11, 20, 0, 55]],
    doneAt: [-11, 21, 0]
  },
  // Backlog: no due date, never started.
  { id: "b-1", title: "Redesign the settings page", category: "development", status: "todo", priority: "medium", estimate: 120 },
  { id: "b-2", title: "Learn keyboard-first navigation patterns", category: "reading", status: "todo", priority: "low", estimate: 60 },
  { id: "b-3", title: "Update the résumé", category: "job-hunting", status: "todo", priority: "high", estimate: 90 },
  { id: "b-4", title: "Plan the Kyoto trip", category: "life", status: "todo", priority: "low", estimate: 45 },
  { id: "b-5", title: "Kanji review system", category: "japanese", status: "todo", priority: "medium", estimate: 30 },
  { id: "b-6", title: "Set up automated backups", category: "development", status: "todo", priority: "medium", estimate: 45 },
  { id: "b-7", title: "Read: The Making of a Manager", category: "reading", status: "todo", priority: "low" },
  { id: "b-8", title: "Book the dentist", category: "health", status: "todo", priority: "medium", estimate: 10 }
];

const NOTES = [
  "Cleaner than expected once the store was split.",
  "Lost 10 minutes to a flaky test.",
  "Good flow — no interruptions.",
  "Had to context-switch halfway."
];

export function seedDemoData(): void {
  const now = iso(new Date());

  TASKS.forEach((task, index) => {
    const created = iso(at(task.dueOffset ?? -14, 8));
    const completed = task.doneAt ? iso(at(task.doneAt[0], task.doneAt[1], task.doneAt[2])) : null;
    const dropped = task.status === "dropped" ? iso(at(task.dueOffset ?? -1, 22)) : null;

    runExecute(
      `INSERT OR REPLACE INTO tasks
       (id, title, description, category_id, status, priority, estimated_minutes, due_date,
        template_id, planned_start_time, planned_end_time, sort_order,
        created_at, updated_at, completed_at, dropped_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
      [
        task.id,
        task.title,
        task.description ?? null,
        task.category,
        task.status,
        task.priority,
        task.estimate ?? null,
        task.dueOffset === undefined ? null : dateKey(task.dueOffset),
        null,
        task.plannedStart ?? null,
        task.plannedEnd ?? null,
        index,
        created,
        completed ?? created,
        completed,
        dropped
      ]
    );

    (task.sessions ?? []).forEach(([dayOffset, hour, minute, minutes], sessionIndex) => {
      const start = at(dayOffset, hour, minute);
      const end = new Date(start.getTime() + minutes * 60_000);
      const entryId = `${task.id}-e${sessionIndex}`;
      runExecute(
        `INSERT OR REPLACE INTO time_entries
         (id, task_id, start_at, end_at, duration_seconds, note, blocker, next_action,
          completion_rate, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          entryId,
          task.id,
          iso(start),
          iso(end),
          minutes * 60,
          NOTES[(sessionIndex + index) % NOTES.length],
          null,
          null,
          task.status === "done" ? 100 : 60,
          iso(start),
          iso(end)
        ]
      );
      runExecute(
        `INSERT OR IGNORE INTO task_timeline_events (id, task_id, event_type, occurred_at, created_at)
         VALUES ($1,$2,$3,$4,$5)`,
        [`${entryId}-start`, task.id, sessionIndex === 0 ? "started" : "resumed", iso(start), iso(start)]
      );
      if (!completed || end.getTime() < new Date(completed).getTime() - 60_000) {
        runExecute(
          `INSERT OR IGNORE INTO task_timeline_events (id, task_id, event_type, occurred_at, created_at)
           VALUES ($1,$2,$3,$4,$5)`,
          [`${entryId}-pause`, task.id, "paused", iso(end), iso(end)]
        );
      }
    });

    if (completed) {
      runExecute(
        `INSERT OR IGNORE INTO task_timeline_events (id, task_id, event_type, occurred_at, created_at)
         VALUES ($1,$2,$3,$4,$5)`,
        [`${task.id}-done`, task.id, "completed", completed, completed]
      );
    }
    if (dropped) {
      runExecute(
        `INSERT OR IGNORE INTO task_timeline_events (id, task_id, event_type, occurred_at, created_at)
         VALUES ($1,$2,$3,$4,$5)`,
        [`${task.id}-dropped`, task.id, "dropped", dropped, dropped]
      );
    }
  });

  // A couple of breaks so the rest/timeline surfaces have data.
  [
    [0, 10, 30, 8],
    [-1, 15, 0, 12]
  ].forEach(([dayOffset, hour, minute, minutes], index) => {
    const start = at(dayOffset, hour, minute);
    const end = new Date(start.getTime() + minutes * 60_000);
    runExecute(
      `INSERT OR REPLACE INTO rest_sessions
       (id, start_at, end_at, duration_seconds, trigger, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [`rest-${index}`, iso(start), iso(end), minutes * 60, "manual", iso(start), iso(end)]
    );
  });

  // Recurring templates for the Plan page.
  [
    { id: "tpl-1", title: "Morning Japanese", category: "japanese", start: plannedAt(20), end: plannedAt(50), type: "daily", days: "[]", estimate: 30 },
    { id: "tpl-2", title: "Deep work block", category: "development", start: plannedAt(90), end: plannedAt(210), type: "weekly", days: "[1,2,3,4,5]", estimate: 120 },
    { id: "tpl-3", title: "Weekly review", category: "life", start: plannedAt(320), end: plannedAt(365), type: "weekly", days: "[5]", estimate: 45 }
  ].forEach((template) => {
    runExecute(
      `INSERT OR REPLACE INTO task_templates
       (id, title, description, category_id, priority, estimated_minutes, planned_start_time,
        planned_end_time, recurrence_type, recurrence_days, enabled, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        template.id,
        template.title,
        null,
        template.category,
        "medium",
        template.estimate,
        template.start,
        template.end,
        template.type,
        template.days,
        1,
        now,
        now
      ]
    );
  });

  // An assistant thread so the dock is not empty.
  const sessionId = "ses-demo";
  runExecute(
    `INSERT OR REPLACE INTO assistant_sessions (id, title, created_at, updated_at) VALUES ($1,$2,$3,$4)`,
    [sessionId, "Plan my afternoon", iso(at(0, 9, 0)), iso(at(0, 9, 2))]
  );
  [
    ["user", "What should I focus on this afternoon?"],
    [
      "assistant",
      "You have **52 minutes** logged on *Ship the onboarding rewrite* and it's your only high-priority item due today. I'd finish that block first, then take the 45-minute PR review at 13:00.\n\nThe weekly update is paused at 18 minutes — worth closing out before the day ends."
    ]
  ].forEach(([role, content], index) => {
    const createdAt = iso(new Date(at(0, 9, 0).getTime() + index * 40_000));
    runExecute(
      `INSERT OR REPLACE INTO assistant_messages (id, role, content, actions, created_at, session_id)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [`msg-${index}`, role, content, null, createdAt, sessionId]
    );
  });

  runExecute(
    `INSERT OR REPLACE INTO daily_debriefs (date, content, provider, model, input_hash, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [
      dateKey(-1),
      "You logged **2h 24m** across three tasks yesterday — your steadiest day this week.\n\nThe timer refactor took 103 minutes against a 90-minute estimate, which is close. Reading slipped to the evening again; if that keeps happening, it may belong there on purpose.",
      "anthropic",
      "claude-opus-5",
      null,
      iso(at(-1, 23, 0)),
      iso(at(-1, 23, 0))
    ]
  );

  // Settings the demo needs: a birth date makes the Life page real.
  const birthYear = new Date().getFullYear() - 29;
  [
    ["birthDate", `${birthYear}-04-12`],
    ["assistantProfile", "Product engineer, building a desktop app solo. Deep work in the mornings."],
    ["dailyFocusTargetMinutes", 240]
  ].forEach(([key, value]) => {
    runExecute("INSERT OR REPLACE INTO settings (key, value) VALUES ($1, $2)", [
      key,
      JSON.stringify(value)
    ]);
  });

  void DAY_MS;
}
