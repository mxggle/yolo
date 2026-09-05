import { addDays, format, startOfWeek } from "date-fns";
import { CalendarDays, ChevronLeft, ChevronRight, Link2, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { useMinuteNow } from "../../hooks/useMinuteNow";
import { filterEvents } from "../../services/calendar/agenda";
import { useCalendarStore } from "../../stores/calendarStore";
import { useSettingsStore } from "../../stores/settingsStore";
import { useTaskStore } from "../../stores/taskStore";
import { useUiStore } from "../../stores/uiStore";
import type { CalendarEventWithCalendar } from "../../types";
import { cn } from "../../utils/cn";
import { parseDateKey, toDateKey } from "../../utils/date";
import { Button } from "../ui/Button";
import { EmptyState } from "../ui/EmptyState";
import { IconButton } from "../ui/IconButton";
import { PageHeader } from "../ui/PageHeader";
import { SegmentedControl } from "../ui/SegmentedControl";
import { EventDetailDialog } from "./EventDetailDialog";
import { ScheduleGrid } from "./ScheduleGrid";

/**
 * The Calendar page: the whole connected schedule, at day or week range, with
 * Yolo's own planned work beside it.
 *
 * This is the page you open to *decide* — where does the writing block go, is
 * Thursday already gone. Today's page answers "what now"; this one answers
 * "what does the week actually look like". Neither tries to be the other.
 */

type CalendarRange = "day" | "week";

const RANGES: { value: CalendarRange; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" }
];

export function CalendarPage() {
  const now = useMinuteNow();
  const accounts = useCalendarStore((state) => state.accounts);
  const events = useCalendarStore((state) => state.events);
  const status = useCalendarStore((state) => state.status);
  const sync = useCalendarStore((state) => state.sync);
  const allTasks = useTaskStore((state) => state.allTasks);
  const startWeekOnMonday = useSettingsStore((state) => state.settings.startWeekOnMonday);
  const showDeclined = useSettingsStore((state) => state.settings.calendarShowDeclined);
  const showAllDay = useSettingsStore((state) => state.settings.calendarShowAllDay);
  const requestRoute = useUiStore((state) => state.requestRoute);
  const requestSettingsTab = useUiStore((state) => state.requestSettingsTab);

  const [range, setRange] = useState<CalendarRange>("week");
  const [anchor, setAnchor] = useState<string>(() => toDateKey());
  const [detailEvent, setDetailEvent] = useState<CalendarEventWithCalendar | null>(null);

  const days = useMemo(() => {
    const date = parseDateKey(anchor);
    if (range === "day") return [anchor];
    const first = startOfWeek(date, { weekStartsOn: startWeekOnMonday ? 1 : 0 });
    return Array.from({ length: 7 }, (_, offset) => toDateKey(addDays(first, offset)));
  }, [anchor, range, startWeekOnMonday]);

  const visibleEvents = useMemo(
    () => filterEvents(events, { showDeclined, showAllDay }),
    [events, showDeclined, showAllDay]
  );

  const step = range === "day" ? 1 : 7;
  const rangeLabel = useMemo(() => {
    const first = parseDateKey(days[0]);
    const last = parseDateKey(days[days.length - 1]);
    if (days.length === 1) return format(first, "EEEE, MMMM d, yyyy");
    return first.getMonth() === last.getMonth()
      ? `${format(first, "MMMM d")} – ${format(last, "d, yyyy")}`
      : `${format(first, "MMM d")} – ${format(last, "MMM d, yyyy")}`;
  }, [days]);

  const isCurrent = days.includes(toDateKey(now));

  function shift(direction: -1 | 1) {
    setAnchor(toDateKey(addDays(parseDateKey(anchor), direction * step)));
  }

  return (
    <div className="page-fixed flex flex-col px-6 py-6">
      <PageHeader
        icon={CalendarDays}
        eyebrow="Calendar"
        title="Schedule"
        description="Your connected calendars beside the work you planned — so you can see what the day already owes before you promise it anything else."
        actions={
          accounts.length > 0 ? (
            <>
              <SegmentedControl
                segments={RANGES}
                value={range}
                onChange={setRange}
                size="sm"
              />
              <IconButton
                icon={RefreshCw}
                label="Sync calendars now"
                variant="secondary"
                onClick={() => void sync()}
                disabled={status === "syncing"}
                className={cn(status === "syncing" && "animate-spin")}
              />
            </>
          ) : null
        }
      />

      {accounts.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No calendar connected yet"
          hint="Connect a Google account and your meetings appear here, on Today, and in the day line — so the hours you already owe are part of the picture."
          dashed
          action={
            <Button
              onClick={() => {
                requestSettingsTab("calendar");
                requestRoute("settings");
              }}
            >
              <Link2 className="h-4 w-4" />
              Connect Google Calendar
            </Button>
          }
        />
      ) : (
        <>
          <div className="mb-3 flex items-center gap-2">
            <IconButton
              icon={ChevronLeft}
              label={range === "day" ? "Previous day" : "Previous week"}
              variant="secondary"
              onClick={() => shift(-1)}
            />
            <IconButton
              icon={ChevronRight}
              label={range === "day" ? "Next day" : "Next week"}
              variant="secondary"
              onClick={() => shift(1)}
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setAnchor(toDateKey(now))}
              disabled={isCurrent}
            >
              Today
            </Button>
            <div className="ml-1 text-sm font-medium tabular-nums text-foreground">
              {rangeLabel}
            </div>
          </div>

          <ScheduleGrid
            days={days}
            events={visibleEvents}
            tasks={allTasks}
            dense={range === "week"}
            onOpenDetail={setDetailEvent}
          />
        </>
      )}

      <EventDetailDialog
        event={detailEvent}
        open={detailEvent !== null}
        onClose={() => setDetailEvent(null)}
      />
    </div>
  );
}
