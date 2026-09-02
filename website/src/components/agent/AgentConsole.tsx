import { useEffect, useMemo, useRef, useState } from "react";
import { useInView, useReducedMotion } from "framer-motion";
import { CornerDownLeft, RefreshCw, Sparkles } from "lucide-react";
import { SCENARIOS, type PaneMetric, type PaneRow, type RunStep } from "../../lib/agent";
import { cn } from "../../lib/cn";
import { LivePane } from "./LivePane";
import { TraceStep } from "./TraceStep";

const DURATION: Record<RunStep["kind"], number> = {
  context: 700,
  tool: 850,
  program: 1650,
  card: 900,
  answer: 900
};

const AUTONOMY_LABEL = { plan: "Plan", ask: "Ask", auto: "Auto" } as const;

/** Fold every effect from the steps revealed so far onto the pane's base state. */
function fold(scenarioIndex: number, revealed: number) {
  const scenario = SCENARIOS[scenarioIndex];
  const rows: PaneRow[] = scenario.pane.rows.map((row) => ({ ...row }));
  const metrics: PaneMetric[] = (scenario.pane.metrics ?? []).map((metric) => ({ ...metric }));

  for (const step of scenario.steps.slice(0, revealed)) {
    for (const effect of step.effects ?? []) {
      const row = rows.find((candidate) => candidate.id === effect.id);
      if (row) {
        if (effect.group !== undefined) row.group = effect.group;
        if (effect.time !== undefined) row.time = effect.time;
        if (effect.state !== undefined) row.state = effect.state;
        if (effect.note !== undefined) row.note = effect.note;
        if (effect.visible !== undefined) row.visible = effect.visible;
      }
      const metric = metrics.find((candidate) => candidate.id === effect.id);
      if (metric && effect.visible !== undefined) metric.visible = effect.visible;
    }
  }
  return { rows, metrics };
}

export function AgentConsole() {
  const reduced = useReducedMotion();
  const shellRef = useRef<HTMLDivElement>(null);
  const inView = useInView(shellRef, { once: true, margin: "-15% 0px" });

  const [index, setIndex] = useState(0);
  const [runId, setRunId] = useState(0);
  const [typed, setTyped] = useState("");
  const [revealed, setRevealed] = useState(0);
  const [phase, setPhase] = useState<"idle" | "typing" | "running" | "done">("idle");

  const scenario = SCENARIOS[index];
  const started = inView || runId > 0;

  // One run = type the prompt, then reveal steps on their own clocks.
  useEffect(() => {
    if (!started) return;
    const steps = SCENARIOS[index].steps;
    const prompt = SCENARIOS[index].prompt;

    if (reduced) {
      setTyped(prompt);
      setRevealed(steps.length);
      setPhase("done");
      return;
    }

    setTyped("");
    setRevealed(0);
    setPhase("typing");

    const timers: number[] = [];
    let cursor = 0;
    const typer = window.setInterval(() => {
      cursor += 2;
      setTyped(prompt.slice(0, cursor));
      if (cursor >= prompt.length) {
        window.clearInterval(typer);
        setPhase("running");
        let elapsed = 420;
        steps.forEach((step, i) => {
          elapsed += DURATION[step.kind];
          timers.push(
            window.setTimeout(() => {
              setRevealed(i + 1);
              if (i === steps.length - 1) setPhase("done");
            }, elapsed)
          );
        });
      }
    }, 22);

    return () => {
      window.clearInterval(typer);
      timers.forEach(window.clearTimeout);
    };
  }, [index, runId, started, reduced]);

  const { rows, metrics } = useMemo(() => fold(index, revealed), [index, revealed]);

  // Keep the newest step in view without yanking the whole page.
  const streamRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = streamRef.current;
    if (!node || reduced) return;
    node.scrollTo({ top: node.scrollHeight, behavior: "smooth" });
  }, [revealed, reduced]);

  const running = phase === "running" || phase === "typing";

  return (
    <div ref={shellRef} className="console">
      <div className="console-bar">
        <div className="dot-row" aria-hidden="true">
          <i /><i /><i />
        </div>
        <p className="ml-1 font-mono text-[11px] text-fg-subtle">yolo — assistant</p>
        <div className="ml-auto flex items-center gap-1.5">
          <span className="chip">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Autonomy: {AUTONOMY_LABEL[scenario.autonomy]}
          </span>
          <span className="chip hidden sm:inline-flex">your model, your key</span>
        </div>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
        {/* transcript */}
        <div className="flex min-w-0 flex-col">
          <div ref={streamRef} className="h-[420px] overflow-y-auto px-4 py-4 sm:h-[468px] sm:px-5">
            <div className="mb-4 flex items-start gap-2.5">
              <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md bg-surface-3 font-mono text-[10px] font-semibold text-fg-muted">
                You
              </span>
              <p className="text-[14px] leading-[1.6] text-fg">
                {typed}
                {phase === "typing" ? <span className="caret" aria-hidden="true" /> : null}
              </p>
            </div>

            {revealed > 0 || phase === "running" ? (
              <div className="trace">
                {scenario.steps.slice(0, revealed).map((step, i) => (
                  <TraceStep key={`${scenario.id}-${i}`} step={step} />
                ))}
                {phase === "running" ? (
                  <p className="flex items-center gap-2 font-mono text-[11px] text-fg-subtle">
                    <span className="thinking-dots" aria-hidden="true">
                      <i /><i /><i />
                    </span>
                    working
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <LivePane pane={scenario.pane} rows={rows} metrics={metrics} running={running} />
      </div>

      {/* composer */}
      <div className="border-t border-line bg-surface-2/50 px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-1.5">
          {SCENARIOS.map((item, i) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setIndex(i);
                setRunId((n) => n + 1);
              }}
              className={cn(
                "rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition-colors",
                i === index
                  ? "border-primary/40 bg-primary-soft text-fg"
                  : "border-line bg-surface text-fg-muted hover:border-line-strong hover:text-fg"
              )}
            >
              {item.chip}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setRunId((n) => n + 1)}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 font-mono text-[11px] text-fg-muted transition-colors hover:border-line-strong hover:text-fg"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Run again
          </button>
        </div>
        <p className="mt-2.5 flex items-center gap-2 font-mono text-[11px] text-fg-subtle">
          <CornerDownLeft className="h-3 w-3" aria-hidden="true" />
          A recorded run of the in-app assistant. Pick another to watch it work.
        </p>
      </div>
    </div>
  );
}
