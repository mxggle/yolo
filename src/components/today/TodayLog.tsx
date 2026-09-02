import { format } from "date-fns";
import { Check, CircleX, Clock, Coffee, Minus, Pause, Play, RotateCcw } from "lucide-react";
import { Fragment, useState } from "react";
import { splitEntrySecondsByDate } from "../../services/statsService";
import { useRestStore } from "../../stores/restStore";
import { useTaskStore } from "../../stores/taskStore";
import { useTimerStore } from "../../stores/timerStore";
import type { TaskTimelineEventType, TimeEntryWithTask } from "../../types";
import { resolveCategoryColor } from "../../utils/category";
import { cn } from "../../utils/cn";
import { toDateKey } from "../../utils/date";
import { formatDurationCompact } from "../../utils/duration";
import { REST_ACCENT } from "../ambient/accent";
import { surfaceCard } from "../ui/Card";
import { EmptyState } from "../ui/EmptyState";
import { EntryDetailDialog } from "./EntryDetailDialog";
import {
  buildTodayLogTimeline,
  gapBefore,
  getTrailingGap,
  type TimelineGap,
  type TimelineItem
} from "./todayLogModel";

export function TodayLog() {
  const entries = useTaskStore((state) => state.todayEntries);
  const events = useTaskStore((state) => state.todayTimelineEvents);
  const restSessions = useRestStore((state) => state.todayRestSessions);
  const now = useTimerStore((state) => state.now);
  const today = toDateKey(now);
  // Track the open entry by id so the dialog stays in sync after a refresh.
  const [detailEntryId, setDetailEntryId] = useState<string | null>(null);
  const detailEntry = entries.find((entry) => entry.id === detailEntryId) ?? null;

  const timeline = buildTodayLogTimeline(entries, restSessions, events, now);
  const trailingGap = getTrailingGap(timeline, now);

  // Running total per task as of each entry, so a task worked in several
  // sessions reads as one tally advancing toward its estimate ("43m / 50m",
  // then "45m / 50m") instead of every session restarting against the full
  // estimate ("2m / 50m").
  const cumulativeByEntry = new Map<string, number>();
  {
    const taskTotals = new Map<string, number>();
    for (const item of timeline) {
      if (item.kind !== "entry") continue;
      const total =
        (taskTotals.get(item.entry.task_id) ?? 0) +
        splitEntrySecondsByDate(item.entry, today, now);
      taskTotals.set(item.entry.task_id, total);
      cumulativeByEntry.set(item.entry.id, total);
    }
  }

  return (
    <div>
      {/* The pane header already says "Log"; this names what the list *is*. */}
      <div className="mb-3 text-micro font-semibold uppercase text-muted-foreground">
        Timeline
      </div>
      {timeline.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No timeline events yet."
          hint="Start a task to begin tracking."
          dashed
        />
      ) : (
        <ol className="relative">
          {timeline.map((item, index) => {
            const isLast = index === timeline.length - 1;
            const gap = gapBefore(timeline, index);

            return (
              <Fragment key={`${item.kind}-${item.id}`}>
                {gap ? <GapRow gap={gap} /> : null}
                {item.kind === "rest" ? (
                  <RestRow item={item} now={now} isLast={isLast} />
                ) : item.kind === "event" ? (
                  <EventRow item={item} isLast={isLast} />
                ) : (
                  <EntryRow
                    item={item}
                    today={today}
                    now={now}
                    isLast={isLast}
                    cumulativeSeconds={cumulativeByEntry.get(item.entry.id) ?? 0}
                    onOpen={() => setDetailEntryId(item.entry.id)}
                  />
                )}
              </Fragment>
            );
          })}
          {trailingGap ? <GapRow gap={trailingGap} /> : null}
        </ol>
      )}
      <EntryDetailDialog
        entry={detailEntry}
        open={detailEntry !== null}
        onClose={() => setDetailEntryId(null)}
      />
    </div>
  );
}

function GapRow({ gap }: { gap: TimelineGap }) {
  const label = gap.kind === "paused" ? `Paused · ${formatDurationCompact(gap.seconds)}` : `${formatDurationCompact(gap.seconds)} gap`;

  return (
    <li className="flex items-stretch gap-3">
      <div className="w-11 shrink-0" aria-hidden="true" />
      <div className="flex w-3 shrink-0 justify-center">
        <span className="border-l border-dashed border-border" />
      </div>
      <div className="flex min-w-0 flex-1 items-center py-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-border px-2.5 py-0.5 text-micro font-medium tabular-nums text-muted-foreground">
          <Minus className="h-3 w-3" aria-hidden="true" />
          {label}
        </span>
      </div>
    </li>
  );
}

const EVENT_PRESENTATION: Record<TaskTimelineEventType, { label: string; Icon: typeof Play; tone: string }> = {
  started: { label: "Started", Icon: Play, tone: "text-primary" },
  paused: { label: "Paused", Icon: Pause, tone: "text-warning-soft-foreground" },
  resumed: { label: "Resumed", Icon: RotateCcw, tone: "text-primary" },
  completed: { label: "Done", Icon: Check, tone: "text-success" },
  dropped: { label: "Dropped", Icon: CircleX, tone: "text-muted-foreground" }
};

function EventRow({ item, isLast }: { item: Extract<TimelineItem, { kind: "event" }>; isLast: boolean }) {
  const { event, start } = item;
  const { label, Icon, tone } = EVENT_PRESENTATION[event.event_type];
  const dotColor = resolveCategoryColor(event.category_color);

  return (
    <li className="flex items-stretch gap-3">
      <div className="w-11 shrink-0 pt-2 text-right tabular-nums">
        <div className="text-xs font-semibold text-foreground">{format(start, "HH:mm")}</div>
      </div>
      <div className="flex w-3 shrink-0 flex-col items-center">
        <span className="relative mt-2.5 inline-flex h-3 w-3 shrink-0 rounded-full ring-2 ring-surface" style={{ backgroundColor: dotColor }} />
        {!isLast ? <span className="w-px flex-1 bg-border" /> : null}
      </div>
      <div className="flex min-w-0 flex-1 items-center py-1.5">
        <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-1 text-micro font-medium">
          <Icon className={cn("h-3 w-3 shrink-0", tone)} aria-hidden="true" />
          <span className={tone}>{label}</span>
          <span className="truncate text-muted-foreground">{event.task_title}</span>
        </span>
      </div>
    </li>
  );
}

function EntryRow({
  item,
  today,
  now,
  isLast,
  cumulativeSeconds,
  onOpen
}: {
  item: Extract<TimelineItem, { kind: "entry" }>;
  today: string;
  now: Date;
  isLast: boolean;
  /** Total time on this entry's task today, up to and including this entry. */
  cumulativeSeconds: number;
  onOpen: () => void;
}) {
  const { entry, start, end, ongoing } = item;
  const duration = splitEntrySecondsByDate(entry, today, now);
  const estimateSeconds = (entry.task_estimated_minutes ?? 0) * 60;
  // Earlier sessions exist when the running total exceeds this session alone.
  const hasEarlierSessions = cumulativeSeconds > duration;
  const overEstimate = estimateSeconds > 0 && cumulativeSeconds > estimateSeconds;
  const dotColor = resolveCategoryColor(entry.category_color);

  return (
    <li className="flex items-stretch gap-3">
      {/* Time anchor */}
      <div className="w-11 shrink-0 pt-3 text-right tabular-nums">
        <div className="text-xs font-semibold text-foreground">{format(start, "HH:mm")}</div>
        <div className="text-micro leading-tight text-muted-foreground">
          {ongoing ? "now" : format(end, "HH:mm")}
        </div>
      </div>

      {/* Rail with node + connector */}
      <div className="flex w-3 shrink-0 flex-col items-center">
        <span className="relative mt-3 flex h-3 w-3 shrink-0 items-center justify-center">
          {ongoing ? (
            <span
              className="absolute inline-flex h-full w-full rounded-full opacity-50 motion-safe:animate-ping"
              style={{ backgroundColor: dotColor }}
            />
          ) : null}
          <span
            className="relative inline-flex h-3 w-3 rounded-full ring-2 ring-surface"
            style={{ backgroundColor: dotColor }}
          />
        </span>
        {!isLast ? <span className="w-px flex-1 bg-border" /> : null}
      </div>

      {/* Entry card — opens the detail/edit dialog. */}
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          surfaceCard,
          "mb-2 min-w-0 flex-1 p-3 text-left outline-none",
          "transition-[border-color,box-shadow] duration-fast hover:border-border-strong hover:shadow-md",
          ongoing && "border-primary/40 ring-1 ring-primary/10"
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-foreground">{entry.task_title}</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              <span
                className="h-2 w-2 shrink-0 rounded-full ring-1 ring-inset ring-black/10 dark:ring-white/20"
                style={{ backgroundColor: dotColor }}
                aria-hidden="true"
              />
              <span className="truncate">{entry.category_name ?? "Inbox"}</span>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-sm font-semibold tabular-nums text-foreground">
              {formatDurationCompact(duration)}
            </div>
            {estimateSeconds > 0 ? (
              <div
                aria-label="Time on this task today vs. its estimate"
                className={cn(
                  "mt-0.5 text-xs tabular-nums",
                  overEstimate
                    ? "font-medium text-warning-soft-foreground"
                    : "text-muted-foreground"
                )}
              >
                {hasEarlierSessions
                  ? `${formatDurationCompact(cumulativeSeconds)} / ${formatDurationCompact(estimateSeconds)}`
                  : `/ ${formatDurationCompact(estimateSeconds)}`}
              </div>
            ) : null}
          </div>
        </div>
        {entry.note ? (
          <div className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">
            {entry.note}
          </div>
        ) : null}
      </button>
    </li>
  );
}

/**
 * A rest marker. Deliberately quieter than an entry — a small calm pill, no
 * card, not clickable — so it reads as "you stepped away", never as a task.
 */
function RestRow({
  item,
  now,
  isLast
}: {
  item: Extract<TimelineItem, { kind: "rest" }>;
  now: Date;
  isLast: boolean;
}) {
  const { start, end, ongoing } = item;
  const seconds = Math.max(0, Math.floor((end.getTime() - start.getTime()) / 1000));
  const accent = `hsl(${REST_ACCENT})`;

  return (
    <li className="flex items-stretch gap-3">
      <div className="w-11 shrink-0 pt-2 text-right tabular-nums">
        <div className="text-xs font-semibold text-foreground">{format(start, "HH:mm")}</div>
      </div>

      {/* Rail node tinted in the rest accent so it sits apart from work nodes. */}
      <div className="flex w-3 shrink-0 flex-col items-center">
        <span className="relative mt-2.5 flex h-3 w-3 shrink-0 items-center justify-center">
          {ongoing ? (
            <span
              className="absolute inline-flex h-full w-full rounded-full opacity-50 motion-safe:animate-ping"
              style={{ backgroundColor: accent }}
            />
          ) : null}
          <span
            className="relative inline-flex h-3 w-3 rounded-full ring-2 ring-surface"
            style={{ backgroundColor: accent }}
          />
        </span>
        {!isLast ? <span className="w-px flex-1 bg-border" /> : null}
      </div>

      <div className="flex min-w-0 flex-1 items-center py-1.5">
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-micro font-medium tabular-nums"
          style={{
            color: accent,
            backgroundColor: `hsl(${REST_ACCENT} / 0.12)`,
            boxShadow: `inset 0 0 0 1px hsl(${REST_ACCENT} / 0.22)`
          }}
        >
          <Coffee className="h-3 w-3" aria-hidden="true" />
          {ongoing ? "Resting…" : `Rest · ${formatDurationCompact(seconds)}`}
        </span>
      </div>
    </li>
  );
}
