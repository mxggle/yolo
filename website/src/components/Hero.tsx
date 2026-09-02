import { Apple, ArrowRight, Github } from "lucide-react";
import { DOWNLOAD, SITE } from "../lib/site";
import { AgentConsole } from "./agent/AgentConsole";
import { Reveal } from "./ui/Reveal";

// Two of these five are outcome claims rather than engine specs: what it reads
// about you (30 days — `WINDOW_DAYS` in services/retrospect/index.ts) and what
// it refuses to make up (the deterministic-math invariant). A strip of pure
// internals sells an agent framework; what Yolo sells is the time underneath.
const PROOF = [
  { value: "30", label: "days of your timing it reads" },
  { value: "19", label: "tools it can call" },
  { value: "3", label: "autonomy levels" },
  { value: "14", label: "model providers" },
  { value: "0", label: "numbers it invents" }
];

export function Hero() {
  return (
    <section id="top" className="relative overflow-hidden pt-[132px] sm:pt-[152px]">
      <div className="grid-field" aria-hidden="true" />
      <div
        className="aura h-[520px] w-[720px] -translate-x-1/2 left-1/2 -top-40"
        style={{ background: "radial-gradient(circle, hsl(var(--primary) / 0.28), transparent 62%)" }}
        aria-hidden="true"
      />
      <div
        className="aura h-[420px] w-[520px] right-[-120px] top-24"
        style={{ background: "radial-gradient(circle, hsl(var(--accent) / 0.16), transparent 62%)" }}
        aria-hidden="true"
      />

      <div className="shell relative">
        <Reveal className="mx-auto max-w-3xl text-center">
          <p className="kicker justify-center">
            <span className="pulse" aria-hidden="true" />
            AI-native desktop agent · v{SITE.version}
          </p>
          <h1 className="h1 mt-6">
            An agent that changes your day —{" "}
            <span className="text-shine">and a record of where it actually went</span>.
          </h1>
          <p className="lede mx-auto mt-6 max-w-2xl">
            Yolo's assistant reads your real schedule, calls tools against it, and writes a small program when
            one call isn't enough. Reversible work happens on its own; everything else stops at a card with
            your name on it. What's left at the end of the day is the honest version.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <a href={DOWNLOAD.mac} className="btn btn-primary">
              <Apple className="h-4 w-4" aria-hidden="true" />
              Download for macOS
            </a>
            <a href="#loop" className="btn btn-ghost">
              See how it works
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <a
              href={SITE.repo}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-11 items-center gap-2 px-2 text-[14px] font-medium text-fg-muted transition-colors hover:text-fg"
            >
              <Github className="h-4 w-4" aria-hidden="true" />
              Source
            </a>
          </div>
        </Reveal>

        <Reveal delay={0.08} className="mt-14 sm:mt-16">
          <AgentConsole />
        </Reveal>

        <Reveal delay={0.12} className="mt-10">
          <dl className="scan-mask grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-5">
            {PROOF.map((item) => (
              <div key={item.label} className="bg-bg px-4 py-5 text-center last:col-span-2 sm:last:col-span-1">
                <dt className="font-mono text-[22px] font-semibold tracking-tight">{item.value}</dt>
                <dd className="mt-1 text-[12.5px] text-fg-muted">{item.label}</dd>
              </div>
            ))}
          </dl>
        </Reveal>
      </div>
    </section>
  );
}
