import { Video } from "lucide-react";
import { useMemo, useState } from "react";
import { findUpNext } from "../../services/calendar/agenda";
import { useMinuteNow } from "../../hooks/useMinuteNow";
import { useCalendarStore } from "../../stores/calendarStore";
import { useSettingsStore } from "../../stores/settingsStore";
import { cn } from "../../utils/cn";
import { EventDetailDialog } from "./EventDetailDialog";
import { eventColor, withAlpha } from "./eventColor";
import { useEventActions } from "./useEventActions";

/**
 * The one line of calendar that earns a place in the day's hero strip: what is
 * happening now, or what is about to.
 *
 * Everything else about the calendar lives in the agenda and the Calendar page.
 * This is the piece you need without looking for it — the difference between
 * noticing a meeting and being late to it — so it is deliberately one chip, and
 * it disappears entirely when the next thing is hours away.
 */
export function UpNextChip() {
  const events = useCalendarStore((state) => state.events);
  const showInToday = useSettingsStore((state) => state.settings.calendarShowInToday);
  const showDeclined = useSettingsStore((state) => state.settings.calendarShowDeclined);
  const now = useMinuteNow();
  const nowMs = now.getTime();

  const { joinMeeting } = useEventActions();
  const [detailOpen, setDetailOpen] = useState(false);

  const upNext = useMemo(() => {
    if (!showInToday) return null;
    const visible = showDeclined
      ? events
      : events.filter((event) => event.self_response !== "declined");
    return findUpNext(visible, new Date(nowMs));
  }, [events, showInToday, showDeclined, nowMs]);

  if (!upNext) return null;

  const { event, live, minutesUntil, minutesRemaining } = upNext;
  const color = eventColor(event);

  return (
    <>
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => setDetailOpen(true)}
          title={`${event.title} · ${event.calendar_summary}`}
          className={cn(
            "inline-flex min-w-0 items-center gap-1.5 rounded-full py-1 pl-2 pr-2.5 text-[11px] font-medium",
            "outline-none transition-colors duration-fast hover:brightness-[0.97] focus-visible:shadow-ring"
          )}
          style={{ backgroundColor: withAlpha(color, live ? 0.18 : 0.1) }}
        >
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: color }}
          />
          <span className="truncate text-foreground">{event.title}</span>
          <span className="shrink-0 tabular-nums text-muted-foreground">
            {live ? `${formatGap(minutesRemaining)} left` : `in ${formatGap(minutesUntil)}`}
          </span>
        </button>

        {event.meeting_url ? (
          <button
            type="button"
            onClick={() => joinMeeting(event)}
            aria-label={`Join ${event.title}`}
            title="Join the call"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground outline-none transition-colors duration-fast hover:bg-primary hover:text-primary-foreground focus-visible:shadow-ring"
          >
            <Video className="h-3 w-3" />
          </button>
        ) : null}
      </div>

      <EventDetailDialog
        event={detailOpen ? event : null}
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
      />
    </>
  );
}

/** "in 4m", "in 45m", "in 2h 10m" — the shortest phrasing that stays exact. */
function formatGap(minutes: number): string {
  if (minutes < 1) return "under a minute";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}
