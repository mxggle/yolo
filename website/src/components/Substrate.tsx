import { BarChart3, Hourglass, Inbox, ListChecks, Timer, Waves } from "lucide-react";
import { Section, SectionHead } from "./ui/Section";
import { Reveal } from "./ui/Reveal";

const SEGMENTS = [
  { label: "Design", color: "#5b8cff", width: 34 },
  { label: "gap", color: "transparent", width: 6 },
  { label: "Meetings", color: "#b07cff", width: 12 },
  { label: "gap", color: "transparent", width: 4 },
  { label: "Dev", color: "#60a5fa", width: 22 },
  { label: "gap", color: "transparent", width: 8 },
  { label: "Writing", color: "#39d8bd", width: 14 }
];

const COMPARE = [
  { title: "Ship onboarding redesign", est: 120, actual: 148 },
  { title: "Review Q3 metrics deck", est: 45, actual: 72 },
  { title: "1:1 with Priya", est: 30, actual: 32 }
];

const SURFACES = [
  { icon: ListChecks, title: "Today", body: "One active task at a time. Start, pause, resume, finish — the timer survives a restart." },
  { icon: Timer, title: "Focus", body: "A single session, a single clock, and a stop note: what happened, what blocked you, what's next." },
  { icon: BarChart3, title: "My Day", body: "Where the hours went, estimate against reality, and an end-of-day debrief in under 180 words." },
  { icon: Inbox, title: "Backlog", body: "Board or table. Everything you're not doing today, kept out of the way of what you are." },
  { icon: Hourglass, title: "Life", body: "Your weeks as a grid. The uncomfortable one." },
  { icon: Waves, title: "Ambient", body: "Rain, fire, a river. Generated in the app, not streamed." }
];

export function Substrate() {
  return (
    <Section id="product">
      <SectionHead
        kicker="The substrate"
        title="An agent is only as good as the record underneath it."
        lede="All of this exists so the agent has something true to reason about: not what you meant to do, but when you started, how long it actually took, and what you said about it afterwards."
      />

      <Reveal delay={0.06} className="mt-14 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)]">
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-[13px] font-semibold">Wednesday, 19 August</p>
            <span className="chip">4h 32m tracked</span>
          </div>

          <div className="px-4 py-5">
            <div className="flex h-2.5 gap-[3px] overflow-hidden rounded-full">
              {SEGMENTS.map((segment, i) => (
                <span
                  key={i}
                  style={{ width: `${segment.width}%`, background: segment.color }}
                  className={segment.color === "transparent" ? "bg-surface-3" : ""}
                  aria-hidden="true"
                />
              ))}
            </div>
            <div className="mt-2 flex justify-between font-mono text-[10.5px] text-fg-subtle">
              <span>08:00</span>
              <span>12:00</span>
              <span>16:00</span>
              <span>20:00</span>
            </div>

            <p className="kicker mt-6 text-[10px]">Estimate vs. reality</p>
            <ul className="mt-3 space-y-3.5">
              {COMPARE.map((item) => {
                const over = item.actual > item.est;
                // One shared scale across the rows, so the bars compare to each
                // other rather than each maxing out its own track.
                const max = Math.max(...COMPARE.map((row) => Math.max(row.est, row.actual)));
                return (
                  <li key={item.title}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-[13px]">{item.title}</span>
                      <span className="shrink-0 font-mono text-[11px] text-fg-subtle">
                        {item.est}m → <span className={over ? "text-amber" : "text-accent"}>{item.actual}m</span>
                      </span>
                    </div>
                    <div className="mt-1.5 space-y-1">
                      <div className="meter">
                        <span style={{ width: `${(item.est / max) * 100}%`, background: "hsl(var(--primary) / 0.55)" }} />
                      </div>
                      <div className="meter">
                        <span
                          style={{
                            width: `${(item.actual / max) * 100}%`,
                            background: over ? "hsl(var(--amber))" : "hsl(var(--accent))"
                          }}
                        />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <p className="border-t border-line bg-surface-2/60 px-4 py-3 text-[12.5px] text-fg-muted">
            This is what <code className="font-mono text-[11.5px]">get_calibration</code> reads. Thirty days of it
            is why the agent argued for two hours instead of forty-five minutes.
          </p>
        </div>

        <ul className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2">
          {SURFACES.map((surface) => {
            const Icon = surface.icon;
            return (
              <li key={surface.title} className="bg-bg p-5">
                <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
                <h3 className="h3 mt-3">{surface.title}</h3>
                <p className="mt-1.5 text-[13px] leading-[1.55] text-fg-muted">{surface.body}</p>
              </li>
            );
          })}
        </ul>
      </Reveal>
    </Section>
  );
}
