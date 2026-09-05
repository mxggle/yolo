import { CalendarDays, MapPin, Play, Users, Video } from "lucide-react";
import { formatClock } from "../../services/calendar/agenda";
import type { CalendarEventWithCalendar } from "../../types";
import { useMinuteNow } from "../../hooks/useMinuteNow";
import { cn } from "../../utils/cn";
import { Badge } from "../ui/Badge";
import { eventColor, withAlpha } from "./eventColor";
import { useEventActions } from "./useEventActions";

/**
 * One mirrored event, as it appears in a day list.
 *
 * The visual weight here is doing product work. Events sit *among* the day's
 * tasks but must not compete with them: a task is something you decided to do
 * and can finish, an event is something already true about your day. So a task
 * gets a card — border, surface, shadow — and an event gets a tinted strip with
 * a colored rail and no elevation. You can tell them apart from across the room
 * without reading a word, which is what lets the two live in one list at all.
 *
 * Actions stay hidden until the row is hovered or focused, so a full day reads
 * as a calm agenda rather than a wall of buttons — but they remain in the DOM
 * and reachable by keyboard.
 */
export function EventRow({
  event,
  onOpenDetail
}: {
  event: CalendarEventWithCalendar;
  onOpenDetail: (event: CalendarEventWithCalendar) => void;
}) {
  const { joinMeeting, focusOnEvent } = useEventActions();
  const now = useMinuteNow();

  const color = eventColor(event);
  const start = new Date(event.start_at);
  const end = new Date(event.end_at);
  const live = !event.all_day && start <= now && end > now;
  const past = end <= now;
  const declined = event.self_response === "declined";

  const meta = [
    event.calendar_summary,
    event.attendee_count > 1 ? `${event.attendee_count} people` : null,
    event.location && !event.meeting_url ? event.location : null
  ].filter(Boolean) as string[];

  return (
    <div
      className={cn(
        "group relative flex items-stretch gap-3 rounded-lg px-2.5 py-2",
        "transition-colors duration-fast",
        past && !live && "opacity-55"
      )}
      style={{
        backgroundColor: withAlpha(color, live ? 0.14 : 0.07),
        ...(live ? { boxShadow: `inset 0 0 0 1px ${withAlpha(color, 0.35)}` } : {})
      }}
    >
      <span
        aria-hidden="true"
        className="w-[3px] shrink-0 rounded-full"
        style={{ backgroundColor: color }}
      />

      <div className="w-[46px] shrink-0 pt-px text-right">
        {event.all_day ? (
          <div className="font-mono text-[10px] uppercase tracking-wide text-muted-foreground">
            all day
          </div>
        ) : (
          <>
            <div className="font-mono text-[11px] font-medium tabular-nums leading-tight text-foreground">
              {formatClock(start)}
            </div>
            <div className="font-mono text-[10px] tabular-nums leading-tight text-subtle">
              {formatClock(end)}
            </div>
          </>
        )}
      </div>

      <button
        type="button"
        onClick={() => onOpenDetail(event)}
        className="min-w-0 flex-1 text-left outline-none focus-visible:rounded-md focus-visible:shadow-ring"
      >
        <div className="flex items-center gap-1.5">
          <span
            className={cn(
              "truncate text-sm font-medium text-foreground",
              declined && "line-through decoration-1"
            )}
          >
            {event.title}
          </span>
          {live ? (
            <Badge variant="primary" dot className="shrink-0 px-1.5 py-0 text-[10px]">
              Now
            </Badge>
          ) : null}
        </div>
        {meta.length > 0 ? (
          <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
            {event.meeting_url ? (
              <Video className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : event.location ? (
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : event.attendee_count > 1 ? (
              <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
            ) : (
              <CalendarDays className="h-3 w-3 shrink-0" aria-hidden="true" />
            )}
            <span className="truncate">{meta.join(" · ")}</span>
          </div>
        ) : null}
      </button>

      <div
        className={cn(
          "flex shrink-0 items-center gap-1 self-center",
          "opacity-0 transition-opacity duration-fast",
          "group-hover:opacity-100 group-focus-within:opacity-100"
        )}
      >
        {event.meeting_url ? (
          <RowAction
            icon={Video}
            label="Join the call"
            onClick={() => joinMeeting(event)}
            accent
          />
        ) : null}
        <RowAction
          icon={Play}
          label="Track this as a focus session"
          onClick={() => void focusOnEvent(event)}
        />
      </div>
    </div>
  );
}

/**
 * A capsule sized to sit inside a row rather than on top of it — the same
 * restraint the task card's row actions use.
 */
function RowAction({
  icon: Icon,
  label,
  onClick,
  accent
}: {
  icon: typeof Play;
  label: string;
  onClick: () => void;
  accent?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-6 w-6 items-center justify-center rounded-full outline-none",
        "transition-colors duration-fast focus-visible:opacity-100 focus-visible:shadow-ring",
        accent
          ? "bg-primary-soft text-primary-soft-foreground hover:bg-primary hover:text-primary-foreground"
          : "text-muted-foreground hover:bg-surface hover:text-foreground"
      )}
    >
      <Icon className="h-3 w-3" />
    </button>
  );
}
