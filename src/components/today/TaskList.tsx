import { AnimatePresence } from "framer-motion";
import { ListTodo } from "lucide-react";
import { useMemo, useState } from "react";
import { AllDayBanner } from "../calendar/AllDayBanner";
import { EventDetailDialog } from "../calendar/EventDetailDialog";
import { EventRow } from "../calendar/EventRow";
import { buildDayAgenda, eventsOnDay, filterEvents } from "../../services/calendar/agenda";
import { useCalendarStore } from "../../stores/calendarStore";
import { useSettingsStore } from "../../stores/settingsStore";
import { useTaskStore } from "../../stores/taskStore";
import type { CalendarEventWithCalendar } from "../../types";
import { toDateKey } from "../../utils/date";
import { partitionTodayTasks } from "../../utils/taskGrouping";
import { AnimatedListItem } from "../ui/AnimatedListItem";
import { Badge } from "../ui/Badge";
import { EmptyState } from "../ui/EmptyState";
import { TaskCard } from "./TaskCard";

/**
 * Today's list — the day as it actually arrives.
 *
 * Tasks and calendar events are interleaved rather than filed in separate
 * sections, because at 10:00 what matters is that the 10:30 thing is next, not
 * whether it came from Google or from you. Work with no time of its own keeps
 * its own band below, so a heavy meeting day can never bury it.
 *
 * The merge itself is `buildDayAgenda` — pure, tested, and clock-injected. This
 * component only decides how each band is drawn.
 */
export function TaskList() {
  const tasks = useTaskStore((state) => state.tasks);
  const events = useCalendarStore((state) => state.events);
  const showInToday = useSettingsStore((state) => state.settings.calendarShowInToday);
  const showDeclined = useSettingsStore((state) => state.settings.calendarShowDeclined);
  const showAllDay = useSettingsStore((state) => state.settings.calendarShowAllDay);

  const [detailEvent, setDetailEvent] = useState<CalendarEventWithCalendar | null>(null);

  const today = toDateKey();
  const { overdue, today: todayTasks } = useMemo(
    () => partitionTodayTasks(tasks, today),
    [tasks, today]
  );

  const dayEvents = useMemo(
    () =>
      showInToday
        ? filterEvents(eventsOnDay(events, today), { showDeclined, showAllDay })
        : [],
    [events, today, showInToday, showDeclined, showAllDay]
  );

  const agenda = useMemo(
    () => buildDayAgenda(dayEvents, todayTasks, today),
    [dayEvents, todayTasks, today]
  );

  if (tasks.length === 0 && dayEvents.length === 0) {
    return (
      <EmptyState
        icon={ListTodo}
        title="What do you want to move forward today?"
        hint="Add your first task above."
        dashed
      />
    );
  }

  const hasTimed = agenda.timed.length > 0;
  const hasUntimed = agenda.untimed.length > 0;

  return (
    <>
      <div className="grid gap-5">
        {overdue.length > 0 ? (
          <section className="grid gap-3">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-warning-soft-foreground">
                Overdue
              </h3>
              <Badge variant="warning">{overdue.length}</Badge>
            </div>
            <AnimatePresence initial={false}>
              {overdue.map((task) => (
                <AnimatedListItem key={task.id}>
                  <TaskCard task={task} />
                </AnimatedListItem>
              ))}
            </AnimatePresence>
          </section>
        ) : null}

        <section className="grid gap-3">
          {overdue.length > 0 ? (
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Today
            </h3>
          ) : null}

          <AllDayBanner events={agenda.allDay} onOpenDetail={setDetailEvent} />

          {!hasTimed && !hasUntimed ? (
            <EmptyState
              title="Nothing scheduled for today yet."
              hint="Add a task above or move one from backlog."
              dashed
            />
          ) : null}

          {/* One <AnimatePresence> across both bands, so a task gaining a
              planned time slides between them instead of blinking out of one
              list and into another. */}
          <AnimatePresence initial={false}>
            {agenda.timed.map((item) => (
              <AnimatedListItem key={item.id}>
                {item.kind === "event" ? (
                  <EventRow event={item.event} onOpenDetail={setDetailEvent} />
                ) : (
                  <TaskCard task={item.task} />
                )}
              </AnimatedListItem>
            ))}

            {hasTimed && hasUntimed ? (
              <AnimatedListItem key="anytime-divider">
                <div className="flex items-center gap-2 pt-1">
                  <h4 className="text-[11px] font-semibold uppercase tracking-wide text-subtle">
                    Anytime
                  </h4>
                  <span className="h-px flex-1 bg-border" aria-hidden="true" />
                </div>
              </AnimatedListItem>
            ) : null}

            {agenda.untimed.map((task) => (
              <AnimatedListItem key={task.id}>
                <TaskCard task={task} />
              </AnimatedListItem>
            ))}
          </AnimatePresence>
        </section>
      </div>

      <EventDetailDialog
        event={detailEvent}
        open={detailEvent !== null}
        onClose={() => setDetailEvent(null)}
      />
    </>
  );
}
