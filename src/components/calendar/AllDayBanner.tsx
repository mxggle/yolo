import type { CalendarEventWithCalendar } from "../../types";
import { eventColor, withAlpha } from "./eventColor";

/**
 * All-day events, as a row of quiet pills above the day.
 *
 * "Berlin", "Anna on leave", "Q3 close" — these frame a day rather than
 * occupying a slot in it. Giving them a band of their own keeps them from
 * pretending to be a 00:00 appointment at the top of the agenda, which is what
 * every calendar that files them inline ends up doing.
 */
export function AllDayBanner({
  events,
  onOpenDetail
}: {
  events: CalendarEventWithCalendar[];
  onOpenDetail: (event: CalendarEventWithCalendar) => void;
}) {
  if (events.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5">
      {events.map((event) => {
        const color = eventColor(event);
        return (
          <button
            key={event.id}
            type="button"
            onClick={() => onOpenDetail(event)}
            title={`${event.title} · ${event.calendar_summary}`}
            className="inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium text-foreground outline-none transition-colors duration-fast hover:brightness-[0.97] focus-visible:shadow-ring"
            style={{ backgroundColor: withAlpha(color, 0.14) }}
          >
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: color }}
            />
            <span className="truncate">{event.title}</span>
          </button>
        );
      })}
    </div>
  );
}
