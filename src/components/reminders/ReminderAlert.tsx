import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Bell, X } from "lucide-react";
import { useEffect, useState } from "react";
import { buildReminderActions } from "../../services/reminders/actions";
import { activeReminders, useReminderStore } from "../../stores/reminderStore";
import { cn } from "../../utils/cn";
import { settle } from "../../utils/motion";
import { Button } from "../ui/Button";

/**
 * The one card in the corner.
 *
 * Exactly one, ever. The system this replaces let every reminder float its own
 * card in the bottom right, so a normal morning ended as a leaning stack with
 * a "4 reminders / Clear all" header on top of it — a pile the user has to
 * dismantle rather than a prompt they can answer. Here the newest unanswered
 * reminder gets the card and the rest are a single quiet line pointing at the
 * inbox.
 *
 * It also never auto-dismisses. A reminder that quietly expires while nobody
 * is at the machine is the failure this whole redesign exists to fix.
 */

const HOLD_ON_SNOOZE_MINUTES = 30;

export function ReminderAlert() {
  const reminders = useReminderStore((state) => state.reminders);
  const mutedUntil = useReminderStore((state) => state.mutedUntil);
  const inboxOpen = useReminderStore((state) => state.inboxOpen);
  const setInboxOpen = useReminderStore((state) => state.setInboxOpen);
  const snooze = useReminderStore((state) => state.snooze);
  const reduceMotion = useReducedMotion();

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const live = activeReminders(reminders, mutedUntil, now);
  // The card speaks for whichever reminder has actually *spoken* and not yet
  // been looked at. `poppedAt` rather than `nudges`, so a reminder that quiet
  // hours or the focus guard held to silent stays in the bell. Once the user
  // has seen it the badge carries it — re-showing the card would be the pile
  // forming again by another route.
  const pending = live.filter((reminder) => !reminder.seen && reminder.poppedAt > 0);
  // While the inbox is open the card would be saying the same thing twice.
  const front = inboxOpen ? undefined : pending[pending.length - 1];
  const others = pending.length - 1;

  const actions = front ? buildReminderActions(front).slice(0, 3) : [];

  return (
    // No positioning of its own: `NotificationCorner` owns the corner, and this
    // card is the pinned bottom item there so a passing toast can never shove
    // the one persistent thing around.
    <div role="region" aria-label="Reminder" aria-live="polite">
      <AnimatePresence initial={false}>
        {front ? (
          <motion.div
            key={front.id}
            // One entrance, one layer, no scale: the card arrives and settles.
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
            transition={reduceMotion ? { duration: 0 } : settle}
            className={cn(
              "pointer-events-auto rounded-xl border border-border bg-surface p-3 shadow-pop",
              "dark:ring-1 dark:ring-inset dark:ring-white/[0.05]"
            )}
          >
            <div className="flex items-start gap-2.5">
              <Bell className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-foreground">
                  {front.taskTitle}
                </div>
                <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  <span className="text-foreground/80">{front.title}</span> · {front.body}
                </div>
              </div>
              <button
                type="button"
                onClick={() => snooze(front.id, HOLD_ON_SNOOZE_MINUTES)}
                className="-mr-1 -mt-1 shrink-0 rounded-md p-1 text-muted-foreground outline-none transition hover:bg-muted hover:text-foreground focus-visible:shadow-ring"
                // Closing the card is not "this never happened": it snoozes,
                // and the reminder stays in the inbox. Nothing is ever lost to
                // an X.
                aria-label={`Snooze ${HOLD_ON_SNOOZE_MINUTES} minutes`}
                title={`Snooze ${HOLD_ON_SNOOZE_MINUTES}m`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap justify-end gap-1.5">
              {actions.map((action) => (
                <Button
                  key={action.id}
                  type="button"
                  size="sm"
                  variant={action.variant ?? "secondary"}
                  onClick={() => void action.run()}
                >
                  {action.label}
                </Button>
              ))}
            </div>

            {others > 0 ? (
              <button
                type="button"
                onClick={() => setInboxOpen(true)}
                className="mt-2 w-full rounded-md border-t border-border pt-2 text-left text-[11px] font-medium text-muted-foreground outline-none transition hover:text-foreground focus-visible:shadow-ring"
              >
                {others} more waiting — review all
              </button>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
