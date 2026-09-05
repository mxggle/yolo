import { format } from "date-fns";
import {
  CalendarDays,
  ExternalLink,
  MapPin,
  Play,
  User,
  Users,
  Video
} from "lucide-react";
import type { ReactNode } from "react";
import { formatEventRange } from "../../services/calendar/agenda";
import type { CalendarEventWithCalendar } from "../../types";
import { formatDurationCompact } from "../../utils/duration";
import { Button } from "../ui/Button";
import { Dialog, DialogDescription, DialogTitle } from "../ui/Dialog";
import { eventColor } from "./eventColor";
import { useEventActions } from "./useEventActions";

/**
 * The full record of one event.
 *
 * Read-only by construction — there is no Save button, because Yolo does not
 * write to your calendar. What it offers instead are the three doors out:
 * join the call, open the event where it can be edited, or turn the hour into
 * tracked work.
 */
export function EventDetailDialog({
  event,
  open,
  onClose
}: {
  event: CalendarEventWithCalendar | null;
  open: boolean;
  onClose: () => void;
}) {
  const { joinMeeting, openInProvider, focusOnEvent } = useEventActions();
  if (!event) return null;

  const color = eventColor(event);
  const start = new Date(event.start_at);
  const end = new Date(event.end_at);
  const minutes = Math.max(0, Math.round((end.getTime() - start.getTime()) / 60_000));

  return (
    <Dialog open={open} onClose={onClose} size="md">
      <div className="p-5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-1.5 h-3 w-3 shrink-0 rounded-full"
            style={{ backgroundColor: color }}
          />
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate">{event.title}</DialogTitle>
            <DialogDescription className="mt-1">
              {format(start, "EEEE, MMMM d")} · {formatEventRange(event)}
              {event.all_day ? "" : ` · ${formatDurationCompact(minutes * 60)}`}
            </DialogDescription>
          </div>
        </div>

        <dl className="mt-5 grid gap-3">
          <Detail icon={CalendarDays} label="Calendar">
            {event.calendar_summary}
            <span className="text-subtle"> · {event.account_email}</span>
          </Detail>

          {event.organizer ? (
            <Detail icon={User} label="Organizer">
              {event.organizer}
            </Detail>
          ) : null}

          {event.attendee_count > 1 ? (
            <Detail icon={Users} label="Guests">
              {event.attendee_count} invited
              {event.self_response && event.self_response !== "accepted"
                ? ` · you: ${responseLabel(event.self_response)}`
                : null}
            </Detail>
          ) : null}

          {event.location ? (
            <Detail icon={MapPin} label="Location">
              {event.location}
            </Detail>
          ) : null}
        </dl>

        {event.description ? (
          // Provider descriptions are HTML in the wire format and arrive here as
          // text; rendering them as plain, scroll-capped text is deliberate —
          // nothing from a calendar invite should be able to inject markup.
          <p className="mt-4 max-h-40 overflow-y-auto whitespace-pre-wrap rounded-lg bg-muted/40 p-3 text-xs leading-relaxed text-muted-foreground">
            {event.description}
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              void focusOnEvent(event);
              onClose();
            }}
          >
            <Play className="h-3.5 w-3.5" />
            Focus on this
          </Button>
          {event.meeting_url ? (
            <Button variant="secondary" size="sm" onClick={() => joinMeeting(event)}>
              <Video className="h-3.5 w-3.5" />
              Join
            </Button>
          ) : null}
          {event.html_link ? (
            <Button variant="ghost" size="sm" onClick={() => openInProvider(event)}>
              <ExternalLink className="h-3.5 w-3.5" />
              Open in Google Calendar
            </Button>
          ) : null}
          <Button variant="ghost" size="sm" className="ml-auto" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function Detail({
  icon: Icon,
  label,
  children
}: {
  icon: typeof CalendarDays;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5 text-sm">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-subtle" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="sr-only">{label}</dt>
        <dd className="truncate text-foreground">{children}</dd>
      </div>
    </div>
  );
}

function responseLabel(response: string): string {
  if (response === "declined") return "declined";
  if (response === "tentative") return "maybe";
  if (response === "needsAction") return "no reply yet";
  return "going";
}
