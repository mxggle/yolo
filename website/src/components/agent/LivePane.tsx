import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { PaneMetric, PaneRow, Scenario } from "../../lib/agent";

const TONE_COLOR: Record<PaneMetric["tone"], string> = {
  primary: "hsl(var(--primary))",
  accent: "hsl(var(--accent))",
  amber: "hsl(var(--amber))",
  violet: "hsl(var(--violet))"
};

/**
 * The right half of the console: the state the agent is operating on. Rows move
 * between groups and appear as the run lands — this is the whole point of the
 * hero, so it mirrors the app's own task rows rather than an abstract graphic.
 */
export function LivePane({
  pane,
  rows,
  metrics,
  running
}: {
  pane: Scenario["pane"];
  rows: PaneRow[];
  metrics: PaneMetric[];
  running: boolean;
}) {
  const reduced = useReducedMotion();

  return (
    <div className="flex h-full flex-col border-line lg:border-l">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold">{pane.title}</p>
          <p className="truncate font-mono text-[11px] text-fg-subtle">{pane.caption}</p>
        </div>
        <span className="chip shrink-0 gap-1.5">
          <span className={"pulse" + (running ? " live" : "")} aria-hidden="true" />
          {running ? "writing" : "synced"}
        </span>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {metrics.length > 0 ? (
          <div className="space-y-3.5">
            {metrics.map((metric) => (
              <div key={metric.id} className={metric.visible ? "" : "opacity-25"}>
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-[13px] font-medium">{metric.label}</p>
                  <p className="font-mono text-[11px] text-fg-muted">{metric.visible ? metric.value : "—"}</p>
                </div>
                <div className="meter mt-2">
                  <span
                    style={{
                      width: metric.visible ? `${Math.round(metric.ratio * 100)}%` : "0%",
                      background: TONE_COLOR[metric.tone]
                    }}
                  />
                </div>
              </div>
            ))}
            <p className="pt-2 font-mono text-[11px] leading-relaxed text-fg-subtle">
              Every figure above is computed in TypeScript from your time entries.
              <br />
              The model is only allowed to narrate them.
            </p>
          </div>
        ) : null}

        {pane.groups.map((group) => {
          // Sorted, because a task the agent just moved has to land in the right
          // place in the day — not at the bottom of the list.
          const groupRows = rows
            .filter((row) => row.group === group && row.visible !== false)
            .sort((a, b) => a.time.localeCompare(b.time));
          return (
            <div key={group} className="space-y-2">
              <p className="kicker text-[10px]">{group}</p>
              {groupRows.length === 0 ? (
                <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center font-mono text-[11px] text-fg-subtle">
                  nothing here
                </p>
              ) : null}
              <AnimatePresence initial={false}>
                {groupRows.map((row) => (
                  <motion.div
                    key={row.id}
                    layout={reduced ? false : "position"}
                    initial={reduced ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.35, ease: [0.22, 0.61, 0.36, 1] }}
                    className="plan-row"
                    data-touched={row.state === "touched" ? "true" : row.state === "drop" ? "drop" : "false"}
                    data-done={row.state === "done" ? "true" : "false"}
                  >
                    <span className="font-mono text-[11px] text-fg-subtle">{row.time}</span>
                    <span className="h-6 rounded-full" style={{ background: row.color }} aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="plan-title block truncate text-[13px] font-medium">{row.title}</span>
                      <span className="block truncate font-mono text-[10.5px] text-fg-subtle">
                        {row.note ?? row.category}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-fg-subtle">{row.minutes}m</span>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </div>
  );
}
