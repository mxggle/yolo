import { Target } from "lucide-react";
import type { TodayStats } from "../../types";
import { formatDurationCompact } from "../../utils/duration";
import { Panel } from "./Panel";

/** Planned time (from estimates) against what the day actually took. */
export function EstimateVsActual({ stats }: { stats: TodayStats }) {
  const planned = stats.estimatedSeconds;
  const actual = stats.actualSeconds;
  const max = Math.max(planned, actual, 1);

  if (planned === 0 && actual === 0) {
    return (
      <Panel title="Estimate vs reality" icon={Target}>
        <p className="py-6 text-center text-sm text-muted-foreground">
          Add task estimates to compare planned time against reality.
        </p>
      </Panel>
    );
  }

  // Same rule as the hero band: the sign lives in the wording, never in both
  // the number and the word.
  const drift = stats.driftSeconds;
  const driftLabel =
    planned === 0
      ? "No plan was set for this day"
      : drift === 0
        ? "Right on plan"
        : `${formatDurationCompact(Math.abs(drift))} ${drift > 0 ? "over" : "under"} plan`;

  return (
    <Panel title="Estimate vs reality" icon={Target}>
      <div className="space-y-4">
        <Bar
          label="Planned"
          value={formatDurationCompact(planned)}
          widthPct={(planned / max) * 100}
          className="bg-muted-foreground/30"
        />
        <Bar
          label="Actual"
          value={formatDurationCompact(actual)}
          widthPct={(actual / max) * 100}
          className="bg-primary"
        />
      </div>
      <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">
        {driftLabel}
      </p>
    </Panel>
  );
}

function Bar({
  label,
  value,
  widthPct,
  className
}: {
  label: string;
  value: string;
  widthPct: number;
  className: string;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold tabular-nums text-foreground">{value}</span>
      </div>
      {/* Square at the baseline, rounded at the data end — the bar reads as a
          measured length rather than a floating pill. */}
      <div className="h-2.5 overflow-hidden rounded-sm bg-muted">
        <div
          className={`h-full rounded-r-sm transition-[width] duration-500 ${className}`}
          style={{ width: `${Math.max(widthPct, 1.5)}%` }}
        />
      </div>
    </div>
  );
}
