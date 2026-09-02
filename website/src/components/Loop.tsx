import { Binary, GitBranch, Radar, ShieldCheck, Undo2 } from "lucide-react";
import { Section, SectionHead } from "./ui/Section";
import { Reveal } from "./ui/Reveal";

const MOVES = [
  {
    icon: Radar,
    title: "Observe",
    body: "Before a token is generated, the app assembles the turn: today's tasks and their planned times, a capped backlog, your categories, a deterministic day briefing, and the memories that rank highest for this message.",
    file: "contextBuilder.ts"
  },
  {
    icon: GitBranch,
    title: "Decide",
    body: "The model receives a tool catalog, not a blank prompt. It replies with a tool-call envelope — or, when there's nothing left to do, with plain prose. There is no third option.",
    file: "responseParser.ts"
  },
  {
    icon: Binary,
    title: "Call",
    body: "Reads are scheduled concurrently, writes sequentially, for up to twelve steps. An unknown tool or a bad argument comes back as a tool result the model has to reckon with — never a crash.",
    file: "toolLoop.ts"
  },
  {
    icon: ShieldCheck,
    title: "Gate",
    body: "Every write crosses one boundary that weighs your autonomy level against this specific call. Updating a task to \"dropped\" is gated exactly like dropping it — destructiveness is judged per call, not per tool.",
    file: "permissions.ts"
  },
  {
    icon: Undo2,
    title: "Account",
    body: "Each call is stored with its outcome and, when the whole mutation can be reversed atomically, its inverse. Revert re-checks that the task hasn't changed underneath you before restoring it.",
    file: "revert.ts"
  }
];

export function Loop() {
  return (
    <Section id="loop">
      <SectionHead
        kicker="One turn"
        title="Five moves between your sentence and your schedule."
        lede="Chat products end at the reply. Yolo's turn is a loop that only stops when the work is done or the model has nothing left to call — and every pass through it leaves a record."
      />

      <Reveal delay={0.06} className="mt-14">
        <ol className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line md:grid-cols-2 lg:grid-cols-5">
          {MOVES.map((move, i) => {
            const Icon = move.icon;
            return (
              <li key={move.title} className="flex flex-col gap-3 bg-bg p-5">
                <div className="flex items-center justify-between">
                  <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span className="font-mono text-[11px] text-fg-subtle">0{i + 1}</span>
                </div>
                <h3 className="h3">{move.title}</h3>
                <p className="text-[13.5px] leading-[1.6] text-fg-muted">{move.body}</p>
                <code className="mt-auto pt-2 font-mono text-[11px] text-fg-subtle">{move.file}</code>
              </li>
            );
          })}
        </ol>
      </Reveal>

      <Reveal delay={0.1} className="mt-6">
        <div className="card grid items-center gap-8 p-6 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
          <div>
            <p className="kicker">The house rule</p>
            <h3 className="h2 mt-4 text-[clamp(1.5rem,2.4vw,2rem)]">
              The model never does the maths.
            </h3>
            <p className="lede mt-4">
              Calibration ratios, focus minutes, overcommitment, free slots — all of it is computed in TypeScript
              from your time entries and handed to the model as finished figures. It is allowed to explain them.
              It is never asked to derive them from raw rows, because that is exactly where language models
              invent things.
            </p>
          </div>

          <div className="rounded-xl border border-line bg-surface-2 p-4">
            <div className="space-y-2.5 font-mono text-[11.5px]">
              <Row label="calibration" value="1.6× · n=14" tone="ok" />
              <Row label="focus today" value="3h 05m / 4h target" tone="ok" />
              <Row label="free slot" value="13:30 → 15:00" tone="ok" />
              <div className="my-1 h-px bg-line" />
              <Row label="model output" value="narration only" tone="muted" />
              <Row label="invented numbers" value="not possible" tone="muted" />
            </div>
          </div>
        </div>
      </Reveal>
    </Section>
  );
}

function Row({ label, value, tone }: { label: string; value: string; tone: "ok" | "muted" }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-fg-subtle">{label}</span>
      <span className={tone === "ok" ? "text-accent" : "text-fg-muted"}>{value}</span>
    </div>
  );
}
