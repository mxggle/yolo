import { Clock } from "lucide-react";
import type { TimeEntryWithTask } from "../../types";
import { cn } from "../../utils/cn";
import { formatDurationCompact } from "../../utils/duration";
import { EmptyState } from "../ui/EmptyState";
import { Panel } from "./Panel";
import { blockInk, buildTimelineModel, formatHourMark } from "./timelineLayout";

/** Below this share of the window a block is too narrow to hold its title. */
const LABEL_MIN_WIDTH_PCT = 7;
const MIN_BLOCK_WIDTH_PCT = 1.2;

/**
 * Signature module: when you actually focused across the day, drawn as
 * category-colored blocks on an hour axis.
 *
 * The track is deliberately read as *two* facts at once — the colored blocks
 * are the focus, and the bare track between them is the day that got away.
 * The header states both in words so the picture never has to be decoded.
 */
export function DayTimeline({
  entries,
  date,
  now
}: {
  entries: TimeEntryWithTask[];
  date: string;
  now: Date;
}) {
  const model = buildTimelineModel(entries, date, now);
  const coverage =
    model.windowSeconds > 0
      ? Math.round((model.trackedSeconds / model.windowSeconds) * 100)
      : 0;

  return (
    <Panel
      title="Day timeline"
      icon={Clock}
      aside={
        model.empty ? null : (
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            <span className="font-medium tabular-nums text-foreground">
              {model.firstLabel} – {model.lastLabel}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {formatDurationCompact(model.trackedSeconds)} focused, {coverage}% of
              the span
            </span>
          </div>
        )
      }
    >
      {model.empty ? (
        <EmptyState
          icon={Clock}
          title="No timeline yet"
          hint="Focus sessions appear here as blocks across the day."
          className="py-8"
        />
      ) : (
        <div>
          <div className="relative h-[68px] overflow-hidden rounded-lg bg-muted ring-1 ring-inset ring-border">
            {/* Hour gridlines — recessive; they locate blocks, they aren't data. */}
            {model.hourMarks.map((hour) => {
              const leftPct =
                ((hour - model.startHour) / (model.endHour - model.startHour)) * 100;
              return (
                <div
                  key={`line-${hour}`}
                  aria-hidden="true"
                  className="absolute bottom-0 top-0 w-px bg-border/70"
                  style={{ left: `${leftPct}%` }}
                />
              );
            })}

            {/* Session blocks. The 2px halo keeps back-to-back sessions from
                fusing into one indistinguishable slab. */}
            {model.blocks.map((block) => {
              const ink = blockInk(block.color);
              const wide = block.widthPct >= LABEL_MIN_WIDTH_PCT;
              return (
                <div
                  key={block.id}
                  style={{
                    left: `${block.leftPct}%`,
                    width: `${Math.max(block.widthPct, MIN_BLOCK_WIDTH_PCT)}%`,
                    backgroundColor: block.color,
                    color: ink,
                    // The halo is the track's own color, so back-to-back
                    // sessions are separated by a gap rather than a seam.
                    boxShadow: "0 0 0 2px hsl(var(--muted))"
                  }}
                  className="absolute bottom-2.5 top-2.5 flex items-center overflow-hidden rounded-md px-2"
                  role="img"
                  aria-label={`${block.taskTitle}, ${block.categoryName}, ${block.startLabel} to ${block.endLabel}, ${formatDurationCompact(block.durationSeconds)}`}
                  title={`${block.taskTitle} · ${block.categoryName}\n${block.startLabel}–${block.endLabel} · ${formatDurationCompact(block.durationSeconds)}`}
                >
                  {wide ? (
                    <span className="truncate text-xs font-medium">
                      {block.taskTitle}
                    </span>
                  ) : null}
                </div>
              );
            })}

            {/* "You are here" on today's timeline. */}
            {model.nowPct !== null ? (
              <div
                aria-hidden="true"
                className="absolute bottom-0 top-0 w-px bg-foreground/50"
                style={{ left: `${model.nowPct}%` }}
              />
            ) : null}
          </div>

          {/* Hour axis. The end labels align to the track's edges instead of
              centring on their gridline, so neither one is clipped. */}
          <div className="relative mt-2 h-4">
            {model.hourMarks.map((hour, index) => {
              const leftPct =
                ((hour - model.startHour) / (model.endHour - model.startHour)) * 100;
              const first = index === 0;
              const last = index === model.hourMarks.length - 1;
              return (
                <span
                  key={`mark-${hour}`}
                  className={cn(
                    "absolute text-xs tabular-nums text-muted-foreground",
                    !first && !last && "-translate-x-1/2"
                  )}
                  style={last ? { right: 0 } : { left: first ? 0 : `${leftPct}%` }}
                >
                  {formatHourMark(hour)}
                </span>
              );
            })}
          </div>
        </div>
      )}
    </Panel>
  );
}
