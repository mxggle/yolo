import { AlertTriangle, Check, CornerDownRight, Layers, RotateCcw, ScanLine } from "lucide-react";
import type { RunStep, Tone } from "../../lib/agent";
import { CodeBlock } from "./Code";

function toneOf(step: RunStep): Tone {
  if (step.kind === "tool") return step.tone;
  if (step.kind === "program") return "meta";
  if (step.kind === "card") return "danger";
  if (step.kind === "answer") return "answer";
  return "read";
}

export function TraceStep({ step }: { step: RunStep }) {
  return (
    <div className="trace-node pb-4" data-tone={toneOf(step)}>
      <StepBody step={step} />
    </div>
  );
}

function StepBody({ step }: { step: RunStep }) {
  if (step.kind === "context") {
    return (
      <div className="pt-0.5">
        <p className="flex items-center gap-2 text-[13px] font-medium">
          <ScanLine className="h-3.5 w-3.5 text-fg-subtle" aria-hidden="true" />
          {step.label}
        </p>
        <p className="mt-1 font-mono text-[11.5px] leading-relaxed text-fg-subtle">{step.detail}</p>
      </div>
    );
  }

  if (step.kind === "tool") {
    return (
      <div className="pt-0.5">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <code className="font-mono text-[12.5px] font-semibold text-fg">{step.name}</code>
          <code className="font-mono text-[11.5px] text-fg-subtle">{step.args}</code>
          {step.status === "executed" ? (
            <span className="tag bg-accent-soft text-accent">
              <Check className="h-2.5 w-2.5" aria-hidden="true" /> applied
            </span>
          ) : null}
        </div>
        <p className="mt-1 flex items-start gap-1.5 font-mono text-[11.5px] leading-relaxed text-fg-muted">
          <CornerDownRight className="mt-[3px] h-3 w-3 shrink-0 text-fg-subtle" aria-hidden="true" />
          {step.result}
        </p>
        {step.undoable ? (
          <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-line px-2 py-1 font-mono text-[10.5px] text-fg-subtle">
            <RotateCcw className="h-3 w-3" aria-hidden="true" /> Revert
          </p>
        ) : null}
      </div>
    );
  }

  if (step.kind === "program") {
    return (
      <div className="overflow-hidden rounded-xl border border-violet/25 bg-violet-soft/40">
        <div className="flex items-center gap-2 border-b border-violet/20 px-3 py-2">
          <Layers className="h-3.5 w-3.5 text-violet" aria-hidden="true" />
          <code className="font-mono text-[12px] font-semibold text-fg">execute_program</code>
          <span className="tag ml-auto bg-violet/10 text-violet">sandboxed</span>
        </div>
        <div className="border-b border-violet/15 bg-surface/50 px-3 py-2.5">
          <CodeBlock lines={step.code} />
        </div>
        <ul className="space-y-1 px-3 py-2.5">
          {step.calls.map((call) => (
            <li key={call} className="flex items-start gap-1.5 font-mono text-[11px] text-fg-muted">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-violet" aria-hidden="true" />
              {call}
            </li>
          ))}
        </ul>
        <p className="border-t border-violet/15 px-3 py-2 font-mono text-[10.5px] text-fg-subtle">{step.note}</p>
      </div>
    );
  }

  if (step.kind === "card") {
    return (
      <div className="rounded-xl border border-danger/35 bg-danger-soft/50 p-3">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px]">
              <span className="text-fg-muted">{step.action}</span>{" "}
              <span className="font-semibold">{step.target}</span>
            </p>
            <p className="truncate font-mono text-[11px] text-fg-subtle">{step.detail}</p>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <span className="inline-flex h-7 items-center rounded-lg bg-danger px-3 text-[12px] font-semibold text-white">
            Apply
          </span>
          <span className="inline-flex h-7 items-center rounded-lg border border-line px-3 text-[12px] font-medium text-fg-muted">
            Dismiss
          </span>
          <span className="ml-auto font-mono text-[10.5px] text-fg-subtle">nothing applied yet</span>
        </div>
      </div>
    );
  }

  return <p className="pt-0.5 text-[14px] leading-[1.65] text-fg">{step.text}</p>;
}
