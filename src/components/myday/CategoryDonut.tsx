import { PieChart } from "lucide-react";
import type { TodayStats } from "../../types";
import { formatDurationCompact } from "../../utils/duration";
import { EmptyState } from "../ui/EmptyState";
import { buildDonutModel, DONUT_CIRCUMFERENCE } from "./donutModel";
import { Panel } from "./Panel";

const RADIUS = DONUT_CIRCUMFERENCE / (2 * Math.PI);
const CENTER = 21;
/** Ring units ≈ 2px of surface between neighbouring arcs at the drawn size. */
const SEGMENT_GAP = 0.8;

/** Where the hours went, as a donut with a category legend. */
export function CategoryDonut({ stats }: { stats: TodayStats }) {
  const { segments, totalSeconds } = buildDonutModel(stats.categoryStats, SEGMENT_GAP);

  return (
    <Panel title="Where the time went" icon={PieChart}>
      {segments.length === 0 ? (
        <EmptyState
          icon={PieChart}
          title="Nothing to break down"
          hint="Track focus against categories to see where time went."
          className="py-8"
        />
      ) : (
        <div className="flex items-center gap-6">
          <div className="relative shrink-0">
            <svg
              width="116"
              height="116"
              viewBox="0 0 42 42"
              className="-rotate-90"
              role="img"
              aria-label={`Time by category: ${segments
                .map((segment) => `${segment.categoryName} ${Math.round(segment.pct)}%`)
                .join(", ")}`}
            >
              <circle
                cx={CENTER}
                cy={CENTER}
                r={RADIUS}
                fill="none"
                stroke="hsl(var(--muted))"
                strokeWidth="4.5"
              />
              {segments.map((segment) => (
                <circle
                  key={segment.categoryId}
                  cx={CENTER}
                  cy={CENTER}
                  r={RADIUS}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth="4.5"
                  strokeDasharray={segment.dashArray}
                  strokeDashoffset={segment.dashOffset}
                  strokeLinecap="butt"
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-lg font-semibold tabular-nums tracking-tight text-foreground">
                {formatDurationCompact(totalSeconds)}
              </span>
              <span className="text-micro uppercase text-muted-foreground">total</span>
            </div>
          </div>

          <ul className="min-w-0 flex-1 space-y-2">
            {segments.map((segment) => (
              <li
                key={segment.categoryId}
                className="flex items-center justify-between gap-3"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-sm ring-1 ring-inset ring-black/10 dark:ring-white/20"
                    style={{ backgroundColor: segment.color }}
                  />
                  <span className="truncate text-sm text-foreground">
                    {segment.categoryName}
                  </span>
                </div>
                <div className="flex shrink-0 items-baseline gap-2">
                  <span className="text-sm font-semibold tabular-nums text-foreground">
                    {formatDurationCompact(segment.seconds)}
                  </span>
                  <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">
                    {Math.round(segment.pct)}%
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}
