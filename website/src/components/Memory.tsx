import { Archive, HelpCircle, Pin, Repeat2 } from "lucide-react";
import { Section, SectionHead } from "./ui/Section";
import { Reveal } from "./ui/Reveal";

const MEMORIES = [
  { text: "Ships best between 09:00 and 11:00 — protect that block.", pinned: true, uses: 31 },
  { text: "Underestimates Dev work by roughly 1.9×.", uses: 24 },
  { text: "\"The deck\" means the Q3 metrics review, not the launch deck.", uses: 12 },
  { text: "Won't take meetings before 10:00 on Tuesdays.", uses: 8 }
];

const ARCHIVED = [
  "Wants Friday afternoons kept clear.",
  "Prefers 25-minute blocks."
];

const SKILLS = [
  {
    name: "Friday cleanup",
    body: "List what's unfinished, re-estimate from calibration, move it to next week, and leave the backlog alone."
  },
  {
    name: "Deck prep",
    body: "Two-hour block the day before, thirty-minute review the morning of, both in Strategy."
  }
];

export function Memory() {
  return (
    <Section id="memory">
      <SectionHead
        kicker="Memory & skills"
        title="It gets better at your day, not at everyone's."
        lede="After a turn settles, a background pass reads what happened and decides whether anything about you is worth keeping — durable facts, and the procedures you keep asking for. Nothing is deleted; contradicted memories are archived where you can see them."
      />

      <Reveal delay={0.06} className="mt-14 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-[13px] font-semibold">What it has learned</p>
            <span className="chip">4 active · 2 archived</span>
          </div>
          <ul className="divide-y divide-line">
            {MEMORIES.map((memory) => (
              <li key={memory.text} className="flex items-start gap-3 px-4 py-3.5">
                {memory.pinned ? (
                  <Pin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                ) : (
                  <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-line-strong" aria-hidden="true" />
                )}
                <p className="min-w-0 flex-1 text-[13.5px] leading-[1.55]">{memory.text}</p>
                <span className="shrink-0 font-mono text-[11px] text-fg-subtle">{memory.uses}×</span>
              </li>
            ))}
          </ul>
          <div className="border-t border-line px-4 py-3.5">
            <p className="kicker text-[10px]">Contradicted, archived — not deleted</p>
            <ul className="mt-2.5 space-y-1.5">
              {ARCHIVED.map((item) => (
                <li key={item} className="flex items-center gap-2 text-[13px] text-fg-subtle line-through">
                  <Archive className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <p className="border-t border-line bg-surface-2/60 px-4 py-3 font-mono text-[11px] text-fg-subtle">
            Edit, pin, restore or forget any of it in Settings.
          </p>
        </div>

        <div className="space-y-6">
          <div className="card overflow-hidden">
            <div className="flex items-center gap-2 border-b border-line px-4 py-3">
              <Repeat2 className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <p className="text-[13px] font-semibold">Procedures it picked up</p>
            </div>
            <ul className="divide-y divide-line">
              {SKILLS.map((skill) => (
                <li key={skill.name} className="px-4 py-3.5">
                  <p className="text-[13.5px] font-semibold">{skill.name}</p>
                  <p className="mt-1 text-[13px] leading-[1.55] text-fg-muted">{skill.body}</p>
                </li>
              ))}
            </ul>
          </div>

          <div className="card p-4">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <p className="text-[13px] font-semibold">And when it genuinely doesn't know</p>
            </div>
            <p className="mt-3 rounded-xl border border-line bg-surface-2 px-3.5 py-3 text-[13.5px] leading-[1.55]">
              &ldquo;Two tasks could be &lsquo;the report&rsquo;. Which one do you mean?&rdquo;
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <span className="chip">Q3 metrics deck</span>
              <span className="chip">Board report draft</span>
            </div>
            <p className="mt-3 text-[13px] leading-[1.6] text-fg-muted">
              One question, no side effects, turn over. A guess that edits the wrong task costs you more than
              being asked.
            </p>
          </div>
        </div>
      </Reveal>
    </Section>
  );
}
