import { useState } from "react";
import { Bell, Check, Clock, ShieldAlert, SlidersHorizontal, Sparkles } from "lucide-react";
import { AUTONOMY, type AutonomyId } from "../lib/agent";
import { cn } from "../lib/cn";
import { Section, SectionHead } from "./ui/Section";
import { Reveal } from "./ui/Reveal";

const ICONS = { plan: SlidersHorizontal, ask: Bell, auto: Sparkles } as const;

const STATE_STYLE = {
  proposed: { label: "read", className: "bg-surface-3 text-fg-muted", icon: Check },
  pending: { label: "queued", className: "bg-amber-soft text-amber", icon: Clock },
  executed: { label: "applied", className: "bg-accent-soft text-accent", icon: Check },
  card: { label: "confirm", className: "bg-danger-soft text-danger", icon: ShieldAlert }
} as const;

export function Autonomy() {
  const [active, setActive] = useState<AutonomyId>("auto");
  const level = AUTONOMY.find((item) => item.id === active) ?? AUTONOMY[2];

  return (
    <Section id="autonomy">
      <SectionHead
        kicker="Autonomy"
        title="You decide how much rope it gets."
        lede="The same request, resolved three ways. This is a real control in the composer, not a setting buried in preferences — move it mid-conversation when the work gets bigger than your trust."
      />

      <Reveal delay={0.06} className="mt-14 grid items-start gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="space-y-2">
          {AUTONOMY.map((item) => {
            const Icon = ICONS[item.id];
            const selected = item.id === active;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActive(item.id)}
                aria-pressed={selected}
                className={cn(
                  "flex w-full items-start gap-3 rounded-xl border p-4 text-left transition-colors duration-200",
                  selected
                    ? "border-primary/45 bg-primary-soft"
                    : "border-line bg-surface hover:border-line-strong"
                )}
              >
                <Icon
                  className={cn("mt-0.5 h-4 w-4 shrink-0", selected ? "text-primary" : "text-fg-subtle")}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="text-[14px] font-semibold">{item.label}</span>
                    <span className="font-mono text-[11px] text-fg-subtle">{item.hint}</span>
                  </span>
                  <span className="mt-1 block text-[13px] leading-[1.55] text-fg-muted">
                    {selected ? item.headline : null}
                  </span>
                </span>
              </button>
            );
          })}

          <p className="pt-3 text-[13.5px] leading-[1.65] text-fg-muted">{level.body}</p>
        </div>

        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="font-mono text-[11px] text-fg-subtle">turn result · autonomy = {level.id}</p>
            <span className="chip">{level.hint}</span>
          </div>
          <ul className="divide-y divide-line">
            {level.outcomes.map((outcome) => {
              const style = STATE_STYLE[outcome.state];
              const Icon = style.icon;
              return (
                <li key={outcome.label} className="flex items-center gap-3 px-4 py-3.5">
                  <Icon
                    className={cn(
                      "h-3.5 w-3.5 shrink-0",
                      outcome.state === "executed" && "text-accent",
                      outcome.state === "pending" && "text-amber",
                      outcome.state === "card" && "text-danger",
                      outcome.state === "proposed" && "text-fg-subtle"
                    )}
                    aria-hidden="true"
                  />
                  <code className="min-w-0 flex-1 truncate font-mono text-[12.5px]">{outcome.label}</code>
                  <span className="hidden font-mono text-[11px] text-fg-subtle sm:inline">{outcome.note}</span>
                  <span className={cn("tag", style.className)}>{style.label}</span>
                </li>
              );
            })}
          </ul>
          <p className="border-t border-line bg-surface-2/60 px-4 py-3 text-[12.5px] leading-relaxed text-fg-muted">
            Destructive calls never slip through, at any level. Neither does anything the app can't undo in one
            piece — starting a timer touches focus entries and timeline rows, so it asks first even in Auto.
          </p>
        </div>
      </Reveal>
    </Section>
  );
}
