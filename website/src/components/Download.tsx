import { Apple, Monitor, Terminal } from "lucide-react";
import { DOWNLOAD, SITE } from "../lib/site";
import { Reveal } from "./ui/Reveal";

const TARGETS = [
  { icon: Apple, label: "macOS", sub: "Universal · .dmg", href: DOWNLOAD.mac, primary: true },
  { icon: Monitor, label: "Windows", sub: "x64 · .exe", href: DOWNLOAD.windows },
  { icon: Terminal, label: "Linux", sub: "Build from source", href: DOWNLOAD.linux }
];

export function Download() {
  return (
    <section id="download" className="relative overflow-hidden py-24 sm:py-32">
      <div
        className="aura h-[420px] w-[720px] left-1/2 top-10 -translate-x-1/2"
        style={{ background: "radial-gradient(circle, hsl(var(--primary) / 0.22), transparent 62%)" }}
        aria-hidden="true"
      />
      <div className="shell relative">
        <Reveal className="card overflow-hidden">
          <div className="grid gap-10 p-8 sm:p-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)] lg:items-center">
            <div>
              <p className="kicker">
                <span className="pulse" aria-hidden="true" />
                Free · open source · v{SITE.version}
              </p>
              <h2 className="h2 mt-5">Give it a day to prove itself.</h2>
              <p className="lede mt-5">
                Install it, run one focus session, then ask the assistant what to do with the rest of the
                afternoon. Start it in Plan mode if you'd rather watch first — it can't touch anything until you
                say so.
              </p>
            </div>

            <div className="space-y-2.5">
              {TARGETS.map((target) => {
                const Icon = target.icon;
                return (
                  <a
                    key={target.label}
                    href={target.href}
                    className={
                      "flex items-center gap-3.5 rounded-xl border px-4 py-3.5 transition-colors " +
                      (target.primary
                        ? "border-primary/45 bg-primary text-primary-fg hover:bg-primary/90"
                        : "border-line bg-surface hover:border-line-strong")
                    }
                  >
                    <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold">{target.label}</span>
                      <span
                        className={
                          "block font-mono text-[11px] " +
                          (target.primary ? "opacity-75" : "text-fg-subtle")
                        }
                      >
                        {target.sub}
                      </span>
                    </span>
                  </a>
                );
              })}
              <p className="pt-1 font-mono text-[11px] leading-relaxed text-fg-subtle">
                The agent needs a model key of your choosing. Everything else works without one.
              </p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
