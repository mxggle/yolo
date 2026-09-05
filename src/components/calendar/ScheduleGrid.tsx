import { format } from "date-fns";
import { useCallback, useEffect, useRef } from "react";
import { useMinuteNow } from "../../hooks/useMinuteNow";
import {
  eventsOnDay,
  formatEventRange,
  layoutDay,
  layoutPlannedTasks
} from "../../services/calendar/agenda";
import { useTaskStore } from "../../stores/taskStore";
import type { CalendarEventWithCalendar, Task } from "../../types";
import { resolveCategoryColor } from "../../utils/category";
import { cn } from "../../utils/cn";
import { parseDateKey, toDateKey } from "../../utils/date";
import { AllDayBanner } from "./AllDayBanner";
import { eventColor, withAlpha } from "./eventColor";

/**
 * The time grid behind both the day and the week view.
 *
 * One component for both because they differ only in how many columns they
 * have and how much room a block gets for its label — not in what they mean.
 * `dense` is the switch: a week column shows planned work as an unlabelled
 * rail, a day column gives it a titled lane of its own.
 *
 * Two decisions worth naming:
 *
 * - **Plan and calendar sit side by side, never stacked.** The left rail is
 *   what you intend; the wider lane is what you owe other people. Overlapping
 *   them would read as a scheduling conflict where there is only a plan, and
 *   the gap between the two columns is exactly the thing worth seeing.
 * - **The grid opens on the working day, not on midnight.** Eight hours of
 *   empty night above your first meeting is not information.
 */

/** Pixels per hour. Tall enough that a 30-minute meeting can show its title. */
const HOUR_PX = 52;

/** Where the scroll starts — early enough to catch a 7am start. */
const OPENING_HOUR = 7;

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

export function ScheduleGrid({
  days,
  events,
  tasks,
  dense,
  onOpenDetail
}: {
  /** Date keys, left to right. One for the day view, seven for the week. */
  days: string[];
  events: CalendarEventWithCalendar[];
  tasks: Task[];
  dense: boolean;
  onOpenDetail: (event: CalendarEventWithCalendar) => void;
}) {
  const now = useMinuteNow();
  const todayKey = toDateKey(now);
  const scrollRef = useRef<HTMLDivElement>(null);
  const categories = useTaskStore((state) => state.categories);
  const categoryColor = useCallback(
    (categoryId: string | null) =>
      categories.find((category) => category.id === categoryId)?.color ?? null,
    [categories]
  );

  // Open on the working day. Runs once per mount rather than on every day
  // change, so paging through weeks keeps the scroll position you were reading.
  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = OPENING_HOUR * HOUR_PX;
  }, []);

  const allDayByDay = days.map((day) =>
    eventsOnDay(events, day).filter((event) => event.all_day)
  );
  const hasAllDay = allDayByDay.some((list) => list.length > 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-card dark:ring-1 dark:ring-inset dark:ring-white/[0.04]">
      {/* Day headings */}
      <div className="flex shrink-0 border-b border-border">
        <div className="w-14 shrink-0" />
        {days.map((day) => {
          const date = parseDateKey(day);
          const isToday = day === todayKey;
          return (
            <div
              key={day}
              className="flex-1 border-l border-border px-2 py-2 text-center first:border-l-0"
            >
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {format(date, "EEE")}
              </div>
              <div
                className={cn(
                  "mx-auto mt-0.5 flex h-6 w-6 items-center justify-center rounded-full text-sm font-semibold tabular-nums",
                  isToday ? "bg-primary text-primary-foreground" : "text-foreground"
                )}
              >
                {format(date, "d")}
              </div>
            </div>
          );
        })}
      </div>

      {/* All-day band — only takes room when there is something in it. */}
      {hasAllDay ? (
        <div className="flex shrink-0 border-b border-border bg-muted/20">
          <div className="w-14 shrink-0 px-2 py-2 text-right text-[10px] uppercase tracking-wide text-subtle">
            all day
          </div>
          {days.map((day, index) => (
            <div key={day} className="min-w-0 flex-1 border-l border-border p-1.5 first:border-l-0">
              <AllDayBanner events={allDayByDay[index] ?? []} onOpenDetail={onOpenDetail} />
            </div>
          ))}
        </div>
      ) : null}

      {/* The hours */}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex" style={{ height: 24 * HOUR_PX }}>
          <div className="relative w-14 shrink-0">
            {HOURS.map((hour) => (
              <div
                key={hour}
                className="absolute right-2 -translate-y-1/2 text-[10px] tabular-nums text-subtle"
                style={{ top: hour * HOUR_PX }}
              >
                {hour === 0 ? "" : format(new Date(2000, 0, 1, hour), "HH:mm")}
              </div>
            ))}
          </div>

          {days.map((day) => (
            <DayColumn
              key={day}
              dateKey={day}
              events={events}
              tasks={tasks}
              dense={dense}
              now={now}
              isToday={day === todayKey}
              categoryColor={categoryColor}
              onOpenDetail={onOpenDetail}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function DayColumn({
  dateKey,
  events,
  tasks,
  dense,
  now,
  isToday,
  categoryColor,
  onOpenDetail
}: {
  dateKey: string;
  events: CalendarEventWithCalendar[];
  tasks: Task[];
  dense: boolean;
  now: Date;
  isToday: boolean;
  categoryColor: (categoryId: string | null) => string | null;
  onOpenDetail: (event: CalendarEventWithCalendar) => void;
}) {
  const positioned = layoutDay(eventsOnDay(events, dateKey), dateKey);
  const planned = layoutPlannedTasks(tasks, dateKey);

  // The plan rail: a hint in a week column, a readable lane in a day column.
  const planWidth = dense ? 6 : 132;
  const hasPlan = planned.length > 0;
  const eventsInset = hasPlan ? planWidth + 6 : 0;

  const nowPct = ((now.getHours() * 60 + now.getMinutes()) / 1440) * 100;

  return (
    <div className="relative min-w-0 flex-1 border-l border-border first:border-l-0">
      {/* Hour lines. The half-hour rule is lighter, so 30-minute blocks read
          without the grid becoming a ledger. */}
      {HOURS.map((hour) => (
        <div key={hour} className="absolute inset-x-0" style={{ top: hour * HOUR_PX }}>
          <div className="h-px bg-border/70" />
          <div className="mt-[25px] h-px bg-border/30" />
        </div>
      ))}

      {hasPlan ? (
        <div className="absolute inset-y-0 left-1" style={{ width: planWidth }}>
          {planned.map((item) => {
            const color = resolveCategoryColor(categoryColor(item.task.category_id));
            return (
              <div
                key={item.task.id}
                title={`Planned · ${item.task.title}`}
                className={cn(
                  "absolute inset-x-0 overflow-hidden rounded-[4px]",
                  dense ? "" : "px-1.5 py-0.5"
                )}
                style={{
                  top: `${item.topPct}%`,
                  height: `${item.heightPct}%`,
                  backgroundColor: withAlpha(color, 0.14),
                  // Dashed, because a plan is an intention rather than a
                  // commitment — the solid rails belong to the calendar.
                  border: `1px dashed ${withAlpha(color, 0.55)}`
                }}
              >
                {dense ? null : (
                  <span className="block truncate text-[10px] font-medium leading-tight text-foreground">
                    {item.task.title}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ) : null}

      <div className="absolute inset-y-0 right-1" style={{ left: eventsInset }}>
        {positioned.map((item) => {
          const color = eventColor(item.event);
          const laneWidth = 100 / item.lanes;
          const past = new Date(item.event.end_at).getTime() <= now.getTime();
          return (
            <button
              key={item.event.id}
              type="button"
              onClick={() => onOpenDetail(item.event)}
              title={`${item.event.title} · ${formatEventRange(item.event)}`}
              className={cn(
                "absolute overflow-hidden rounded-md py-0.5 pl-2 pr-1.5 text-left outline-none",
                "transition-[filter] duration-fast hover:brightness-[0.97] focus-visible:shadow-ring",
                past && "opacity-60"
              )}
              style={{
                top: `${item.topPct}%`,
                height: `${item.heightPct}%`,
                left: `${item.lane * laneWidth}%`,
                width: `calc(${laneWidth}% - 2px)`,
                backgroundColor: withAlpha(color, 0.16),
                boxShadow: `inset 3px 0 0 0 ${color}`
              }}
            >
              <span className="block truncate text-[11px] font-medium leading-tight text-foreground">
                {item.event.title}
              </span>
              {item.heightPct > 2.5 ? (
                <span className="block truncate text-[10px] leading-tight text-muted-foreground">
                  {formatEventRange(item.event)}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {isToday ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 z-10"
          style={{ top: `${nowPct}%` }}
        >
          <div className="h-px bg-destructive" />
          <div className="absolute -left-[3px] -top-[3px] h-1.5 w-1.5 rounded-full bg-destructive" />
        </div>
      ) : null}
    </div>
  );
}
