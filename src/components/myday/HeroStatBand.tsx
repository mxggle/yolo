import { CheckCircle2, Clock, Target } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { TodayStats } from "../../types";
import { cn } from "../../utils/cn";
import { formatDurationCompact } from "../../utils/duration";
import { surfaceCard } from "../ui/Card";

/**
 * The headline truth of the day: time focused, tasks completed, and how far
 * actual focus drifted from the day's plan.
 *
 * The three are peers, so they are drawn as peers — same chip, same numeral
 * size, same label rhythm. Emphasising one with a bigger, gradient-filled
 * number made the other two look like footnotes for the same class of fact.
 */
export function HeroStatBand({ stats }: { stats: TodayStats }) {
  const hasPlan = stats.estimatedSeconds > 0;
  const drift = stats.driftSeconds;

  // A signed number next to the word "under" says the same thing twice and
  // reads as a contradiction ("-5h 21m under plan"). The direction lives in
  // the label; the number is always a plain magnitude.
  const driftValue = hasPlan ? formatDurationCompact(Math.abs(drift)) : "—";
  const driftLabel = !hasPlan
    ? "no plan set"
    : drift === 0
      ? "right on plan"
      : drift > 0
        ? "over plan"
        : "under plan";

  return (
    // Three-up only once the *page column* can hold three cards, not once the
    // window can: the canvas is a column beside the thread, so a viewport `sm:`
    // fires while there is still only room for one card and the captions clip.
    <div className="grid grid-cols-1 gap-4 @[560px]:grid-cols-3">
      <Stat
        icon={Clock}
        accent
        caption="Focused"
        value={formatDurationCompact(stats.totalFocusSeconds)}
        label="of tracked time today"
      />
      <Stat
        icon={CheckCircle2}
        caption="Completed"
        value={String(stats.completedTaskCount)}
        label={stats.completedTaskCount === 1 ? "task done" : "tasks done"}
        sub={stats.droppedTaskCount > 0 ? `${stats.droppedTaskCount} dropped` : undefined}
      />
      <Stat
        icon={Target}
        caption="Against plan"
        value={driftValue}
        valueClassName={
          !hasPlan ? "text-muted-foreground" : drift > 0 ? "text-warning" : "text-foreground"
        }
        label={driftLabel}
      />
    </div>
  );
}

function Stat({
  icon: Icon,
  caption,
  value,
  label,
  sub,
  accent = false,
  valueClassName
}: {
  icon: LucideIcon;
  caption: string;
  value: string;
  label: string;
  sub?: string;
  accent?: boolean;
  valueClassName?: string;
}) {
  return (
    <div className={`${surfaceCard} p-5`}>
      <div className="flex items-center gap-2">
        <span
          className={cn(
            "flex h-6 w-6 shrink-0 items-center justify-center rounded-md",
            accent
              ? "bg-primary-soft text-primary-soft-foreground"
              : "bg-muted text-muted-foreground"
          )}
        >
          <Icon className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
        </span>
        <span className="truncate text-micro font-semibold uppercase text-muted-foreground">
          {caption}
        </span>
      </div>
      <div
        className={cn(
          "mt-3 truncate text-3xl font-semibold tabular-nums",
          valueClassName ?? "text-foreground"
        )}
      >
        {value}
      </div>
      <div className="mt-1 text-sm text-muted-foreground">
        {label}
        {sub ? <span className="text-subtle"> · {sub}</span> : null}
      </div>
    </div>
  );
}
