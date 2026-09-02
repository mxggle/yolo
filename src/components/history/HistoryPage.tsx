import { format } from "date-fns";
import { CalendarDays, Clock } from "lucide-react";
import { useState } from "react";
import { splitEntrySecondsByDate } from "../../services/statsService";
import { useSettingsStore } from "../../stores/settingsStore";
import { useTaskStore } from "../../stores/taskStore";
import { cn } from "../../utils/cn";
import { formatDateLabel, parseDateKey } from "../../utils/date";
import { formatDurationCompact } from "../../utils/duration";
import { CategoryDot } from "../ui/CategoryDot";
import { DateField } from "../ui/DateField";
import { EmptyState } from "../ui/EmptyState";
import { PageHeader } from "../ui/PageHeader";
import { surfaceCard } from "../ui/Card";

export function HistoryPage() {
  const selectedDate = useTaskStore((state) => state.selectedDate);
  const setSelectedDate = useTaskStore((state) => state.setSelectedDate);
  const historyStats = useTaskStore((state) => state.historyStats);
  const entries = useTaskStore((state) => state.selectedDateEntries);
  const startWeekOnMonday = useSettingsStore(
    (state) => state.settings.startWeekOnMonday
  );

  // The store refresh is async; dim the detail area while a switch is in flight
  // so the panel doesn't look frozen mid-load.
  const [switching, setSwitching] = useState(false);
  async function changeDate(date: string) {
    setSwitching(true);
    try {
      await setSelectedDate(date);
    } finally {
      setSwitching(false);
    }
  }

  const selectedDay = historyStats.find((day) => day.date === selectedDate);
  const busiest = Math.max(1, ...historyStats.map((day) => day.totalFocusSeconds));

  return (
    <div className="h-full overflow-y-auto px-6 py-7">
      {/* `@container`: the page lives in the canvas *column*, which is routinely
          half the width of the window. Everything below sizes against this
          column so a wide window with a wide thread never fires a breakpoint
          the column can't honour. */}
      <div className="@container mx-auto max-w-5xl">
        <PageHeader
          icon={CalendarDays}
          eyebrow="History"
          title="Last 7 days"
          description="Pick a day to read back what it was actually spent on."
          actions={
            <DateField
              value={selectedDate}
              onChange={(date) => {
                if (date) void changeDate(date);
              }}
              label="Jump to a day"
              startWeekOnMonday={startWeekOnMonday}
            />
          }
        />

        {/* Week strip — each card carries a proportional bar so the shape of
            the week is readable before any number is. */}
        <div className="grid grid-cols-2 gap-2.5 @[420px]:grid-cols-4 @[760px]:grid-cols-7">
          {historyStats.map((day) => {
            const isSelected = day.date === selectedDate;
            return (
              <button
                key={day.date}
                type="button"
                onClick={() => void changeDate(day.date)}
                aria-pressed={isSelected}
                className={cn(
                  "rounded-lg border p-3 text-left outline-none",
                  "transition-[box-shadow,border-color,background-color] duration-fast focus-visible:shadow-ring",
                  isSelected
                    ? "border-primary/40 bg-primary-soft shadow-sm"
                    : "border-border bg-surface hover:border-border-strong hover:bg-surface-2"
                )}
              >
                <div
                  className={cn(
                    "text-micro font-semibold uppercase",
                    isSelected
                      ? "text-primary-soft-foreground/80"
                      : "text-muted-foreground"
                  )}
                >
                  {format(parseDateKey(day.date), "EEE d")}
                </div>
                <div
                  className={cn(
                    "mt-1.5 text-lg font-semibold tabular-nums",
                    isSelected ? "text-primary-soft-foreground" : "text-foreground"
                  )}
                >
                  {formatDurationCompact(day.totalFocusSeconds)}
                </div>
                <div className="mt-2 h-1 overflow-hidden rounded-sm bg-muted">
                  <div
                    className={cn(
                      "h-full rounded-r-sm",
                      isSelected ? "bg-primary" : "bg-muted-foreground/40"
                    )}
                    style={{
                      width: `${(day.totalFocusSeconds / busiest) * 100}%`
                    }}
                  />
                </div>
                <div
                  className={cn(
                    "mt-1.5 text-xs tabular-nums",
                    isSelected
                      ? "text-primary-soft-foreground/80"
                      : "text-muted-foreground"
                  )}
                >
                  {day.completedTaskCount} done
                </div>
              </button>
            );
          })}
        </div>

        {/* Detail area */}
        <div
          aria-busy={switching}
          className={cn(
            "mt-5 grid gap-5 transition-opacity duration-fast @[760px]:grid-cols-[280px_1fr]",
            switching ? "opacity-60" : "opacity-100"
          )}
        >
          <aside className={`${surfaceCard} p-4`}>
            <div className="text-micro font-semibold uppercase text-muted-foreground">
              {formatDateLabel(selectedDate)}
            </div>

            {selectedDay ? (
              <>
                <dl className="mt-3 divide-y divide-border">
                  <Metric
                    label="Total focus"
                    value={formatDurationCompact(selectedDay.totalFocusSeconds)}
                  />
                  <Metric
                    label="Completed"
                    value={String(selectedDay.completedTaskCount)}
                  />
                  <Metric
                    label="Dropped"
                    value={String(selectedDay.droppedTaskCount)}
                  />
                  <Metric
                    label="Against plan"
                    value={
                      selectedDay.estimatedSeconds === 0
                        ? "—"
                        : formatDurationCompact(Math.abs(selectedDay.driftSeconds))
                    }
                    // Same rule as My Day: the word carries the direction, so
                    // the number never contradicts its own label.
                    note={
                      selectedDay.estimatedSeconds === 0
                        ? "no plan set"
                        : selectedDay.driftSeconds === 0
                          ? "right on plan"
                          : selectedDay.driftSeconds > 0
                            ? "over plan"
                            : "under plan"
                    }
                  />
                </dl>

                {selectedDay.categoryStats.length > 0 ? (
                  <div className="mt-4 border-t border-border pt-3">
                    <div className="text-micro font-semibold uppercase text-muted-foreground">
                      By category
                    </div>
                    <div className="mt-2 grid gap-2">
                      {selectedDay.categoryStats.map((category) => (
                        <div
                          key={category.categoryId}
                          className="flex items-center justify-between gap-3"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <CategoryDot color={category.color} />
                            <span className="truncate text-xs text-muted-foreground">
                              {category.categoryName}
                            </span>
                          </div>
                          <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                            {formatDurationCompact(category.totalSeconds)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                This day is outside the last seven, so only its records are shown.
              </p>
            )}
          </aside>

          <section className={`${surfaceCard} p-4`}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-1.5 text-micro font-semibold uppercase text-muted-foreground">
                <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Time records
              </h2>
              <span className="text-xs tabular-nums text-muted-foreground">
                {entries.length} {entries.length === 1 ? "record" : "records"}
              </span>
            </div>

            <div className="grid gap-2">
              {entries.length === 0 ? (
                <EmptyState
                  icon={Clock}
                  title="No entries for this date."
                  hint="Select a day with recorded focus sessions."
                  dashed
                />
              ) : (
                entries.map((entry) => {
                  const start = new Date(entry.start_at);
                  const end = entry.end_at ? new Date(entry.end_at) : new Date();
                  const seconds = splitEntrySecondsByDate(entry, selectedDate, end);
                  return (
                    <div
                      key={entry.id}
                      className="rounded-lg border border-border bg-surface-2/60 p-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <CategoryDot color={entry.category_color} />
                            <span className="truncate text-sm font-medium text-foreground">
                              {entry.task_title}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-1.5 pl-4 text-xs text-muted-foreground">
                            <span className="font-medium tabular-nums text-foreground/70">
                              {format(start, "HH:mm")} –{" "}
                              {entry.end_at ? format(end, "HH:mm") : "now"}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">
                              {entry.category_name ?? "Inbox"}
                            </span>
                          </div>
                        </div>
                        <div className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                          {formatDurationCompact(seconds)}
                        </div>
                      </div>
                      {entry.note ? (
                        <p className="mt-2.5 break-words border-t border-border pt-2.5 text-xs leading-relaxed text-muted-foreground">
                          {entry.note}
                        </p>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  note
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex items-baseline gap-1.5 text-right">
        <span className="text-sm font-semibold tabular-nums text-foreground">
          {value}
        </span>
        {note ? <span className="text-xs text-subtle">{note}</span> : null}
      </dd>
    </div>
  );
}
