import { Ban, Gauge, Layers, Timer } from "lucide-react";
import { Section, SectionHead } from "./ui/Section";
import { Reveal } from "./ui/Reveal";
import { CodeBlock } from "./agent/Code";

const PROGRAM = [
  "// \"push everything after lunch back by 30 minutes,",
  "//  but don't touch anything already running\"",
  "",
  "const today = await list_tasks({ scope: \"today\" });",
  "let moved = 0;",
  "",
  "for (const task of today.data) {",
  "  if (task.status === \"in_progress\") continue;",
  "  if (task.planned_start_time < \"13:00\") continue;",
  "",
  "  await update_task({",
  "    task_id: task.id,",
  "    planned_start_time: shift(task.planned_start_time, 30)",
  "  });",
  "  moved++;",
  "}",
  "",
  "return `shifted ${moved} tasks`;"
];

const LIMITS = [
  { icon: Timer, label: "Wall-clock timeout", value: "the turn can't hang" },
  { icon: Gauge, label: "Call, heap, stack and output budgets", value: "no runaway loops" },
  { icon: Ban, label: "No network, no filesystem", value: "it can only reach your tools" },
  { icon: Layers, label: "Writes cross the same gate", value: "Auto and Ask still apply" }
];

export function Programs() {
  return (
    <Section id="programs">
      <SectionHead
        kicker="Programmatic tool calling"
        title="When one call isn't enough, it writes a program."
        lede="Bulk edits, conditionals, anything shaped like &ldquo;for each of these, if that, then this&rdquo; — a chat agent burns twelve round-trips on it and drifts halfway through. Yolo's agent emits a single small JavaScript program and runs it against its own tools."
      />

      <Reveal delay={0.06} className="mt-14 grid items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <div className="card overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <Layers className="h-3.5 w-3.5 text-violet" aria-hidden="true" />
            <code className="font-mono text-[12px] font-semibold">execute_program</code>
            <span className="tag ml-auto bg-violet-soft text-violet">QuickJS · isolated</span>
          </div>
          <div className="overflow-x-auto px-4 py-4">
            <CodeBlock lines={PROGRAM} />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-surface-2/60 px-4 py-3 font-mono text-[11px] text-fg-subtle">
            <span>7 host calls</span>
            <span>·</span>
            <span>0 network</span>
            <span>·</span>
            <span>returned &ldquo;shifted 4 tasks&rdquo;</span>
          </div>
        </div>

        <div className="space-y-6">
          <ul className="space-y-3">
            {LIMITS.map((limit) => {
              const Icon = limit.icon;
              return (
                <li key={limit.label} className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-violet" aria-hidden="true" />
                  <span>
                    <span className="block text-[13.5px] font-medium">{limit.label}</span>
                    <span className="block font-mono text-[11px] text-fg-subtle">{limit.value}</span>
                  </span>
                </li>
              );
            })}
          </ul>

          <p className="text-[13.5px] leading-[1.65] text-fg-muted">
            If the program is cut off mid-flight, the agent reports which calls already landed rather than
            claiming the whole thing rolled back. And if the sandbox can't start at all, the loop quietly falls
            back to calling tools one at a time — the turn still finishes.
          </p>
        </div>
      </Reveal>
    </Section>
  );
}
