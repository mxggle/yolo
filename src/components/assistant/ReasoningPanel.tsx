import { ChevronDown, ChevronRight, Check } from "lucide-react";
import { useState } from "react";

type ReasoningPanelProps = {
  steps: string[];
  active: boolean;
};

export function ReasoningPanel({ steps, active }: ReasoningPanelProps) {
  const [expanded, setExpanded] = useState(active);
  const label = active ? "Thinking" : "Thought process";
  const Chevron = expanded ? ChevronDown : ChevronRight;

  return (
    <div className="overflow-hidden rounded-lg border border-border/70 bg-surface-2">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground outline-none transition-colors duration-fast hover:bg-muted/60 hover:text-foreground"
        aria-expanded={expanded}
      >
        <Chevron className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
        {active ? <ThinkingDots /> : null}
      </button>

      {expanded ? (
        <div className="space-y-1.5 border-t border-border/60 px-2.5 py-2">
          {active ? <ActiveSteps steps={steps} /> : <DoneSteps steps={steps} />}
        </div>
      ) : null}
    </div>
  );
}

function ThinkingDots() {
  return (
    <span className="ml-1 flex items-center gap-0.5" aria-hidden="true">
      <span className="h-1 w-1 rounded-full bg-primary motion-safe:animate-pulse" />
      <span className="h-1 w-1 rounded-full bg-primary motion-safe:animate-pulse [animation-delay:200ms]" />
      <span className="h-1 w-1 rounded-full bg-primary motion-safe:animate-pulse [animation-delay:400ms]" />
    </span>
  );
}

function ActiveSteps({ steps }: { steps: string[] }) {
  if (steps.length === 0) {
    return (
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary motion-safe:animate-pulse" />
        Analyzing…
      </div>
    );
  }
  const completed = steps.slice(0, -1);
  const current = steps[steps.length - 1];
  return (
    <>
      {completed.map((step, index) => (
        <CompletedStep key={index} step={step} />
      ))}
      <div className="flex items-center gap-1.5 text-xs text-foreground">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary motion-safe:animate-pulse" />
        <span className="min-w-0 flex-1 truncate">{current}</span>
      </div>
    </>
  );
}

function DoneSteps({ steps }: { steps: string[] }) {
  return (
    <>
      {steps.map((step, index) => (
        <CompletedStep key={index} step={step} />
      ))}
    </>
  );
}

function CompletedStep({ step }: { step: string }) {
  return (
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <Check className="h-3 w-3 shrink-0 text-success" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{step}</span>
    </div>
  );
}
