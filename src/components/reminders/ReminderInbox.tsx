import * as Popover from "@radix-ui/react-popover";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Bell, BellOff, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { buildReminderActions } from "../../services/reminders/actions";
import { nextAlertAt } from "../../services/reminders/policy";
import type { Reminder } from "../../services/reminders/types";
import { activeReminders, useReminderStore } from "../../stores/reminderStore";
import { cn } from "../../utils/cn";
import { settle } from "../../utils/motion";
import { Button } from "../ui/Button";

/**
 * The reminder inbox: one bell, one list, one place everything ends up.
 *
 * This is the structural half of the fix for the old bottom-right pile. There,
 * every reminder was its own floating card and N reminders meant N cards
 * fighting for the same corner. Here N reminders is one number on one bell —
 * the corner shows at most a single card (see `ReminderAlert`), and the rest
 * of the story is behind this button, where a list belongs.
 *
 * Nothing in here expires on a timer. A reminder leaves when it is answered,
 * snoozed, or dismissed, and not before.
 */

const MUTE_MINUTES = 60;

function relativeTime(from: number, now: number): string {
  const minutes = Math.round((now - from) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return `${hours}h ago`;
}

function heldLabel(reminder: Reminder, now: number): string | null {
  if (now >= reminder.holdUntil) {
    // Once a reminder has spent its ladder it stays listed but stops speaking;
    // say so, so silence never reads as "the app forgot".
    return nextAlertAt(reminder) === null ? "no more alerts" : null;
  }
  const minutes = Math.max(1, Math.round((reminder.holdUntil - now) / 60_000));
  return minutes >= 60 ? `snoozed ${Math.round(minutes / 60)}h` : `snoozed ${minutes}m`;
}

export function ReminderInbox() {
  const reminders = useReminderStore((state) => state.reminders);
  const mutedUntil = useReminderStore((state) => state.mutedUntil);
  const inboxOpen = useReminderStore((state) => state.inboxOpen);
  const focusedReminderId = useReminderStore((state) => state.focusedReminderId);
  const setInboxOpen = useReminderStore((state) => state.setInboxOpen);
  const dismissAll = useReminderStore((state) => state.dismissAll);
  const muteFor = useReminderStore((state) => state.muteFor);
  const clearMute = useReminderStore((state) => state.clearMute);
  const reduceMotion = useReducedMotion();

  // A minute clock, only while the popover is open: the list shows relative
  // times and snooze countdowns, and a frozen "3m ago" is a small lie.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!inboxOpen) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [inboxOpen]);

  const muted = now < mutedUntil;
  const live = activeReminders(reminders, mutedUntil, now);
  const badge = live.length;
  const unseen = !muted && live.some((reminder) => !reminder.seen);

  return (
    <Popover.Root open={inboxOpen} onOpenChange={setInboxOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          aria-label={badge > 0 ? `Reminders (${badge})` : "Reminders"}
          title={muted ? "Reminders paused" : "Reminders"}
          className={cn(
            "relative inline-flex h-8 w-8 items-center justify-center rounded-md outline-none",
            "transition-[background-color,color,box-shadow] duration-fast",
            "focus-visible:shadow-ring hover:bg-muted",
            unseen ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            muted && "opacity-60"
          )}
        >
          {muted ? <BellOff className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
          {badge > 0 ? (
            <span
              className={cn(
                "absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full px-1",
                "text-[10px] font-semibold leading-none tabular-nums",
                unseen
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              )}
            >
              {badge > 9 ? "9+" : badge}
            </span>
          ) : null}
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          className={cn(
            "z-50 w-[360px] overflow-hidden rounded-xl border border-border bg-surface shadow-pop",
            "dark:ring-1 dark:ring-inset dark:ring-white/[0.05]",
            "data-[state=open]:animate-scale-in data-[side=bottom]:origin-top"
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
            <span className="text-xs font-semibold text-foreground">
              {muted
                ? "Reminders paused"
                : badge > 0
                  ? `${badge} waiting`
                  : "Reminders"}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => (muted ? clearMute() : muteFor(MUTE_MINUTES))}
                className="rounded-md px-1.5 py-0.5 text-xs font-medium text-muted-foreground outline-none transition hover:bg-muted hover:text-foreground focus-visible:shadow-ring"
              >
                {muted ? "Resume" : "Pause 1h"}
              </button>
              {reminders.length > 0 ? (
                <button
                  type="button"
                  onClick={dismissAll}
                  className="rounded-md px-1.5 py-0.5 text-xs font-medium text-muted-foreground outline-none transition hover:bg-muted hover:text-foreground focus-visible:shadow-ring"
                >
                  Clear
                </button>
              ) : null}
            </div>
          </div>

          <div className="max-h-[min(60vh,420px)] overflow-y-auto">
            {reminders.length === 0 ? (
              <div className="flex flex-col items-center gap-1.5 px-4 py-8 text-center">
                <Check className="h-5 w-5 text-success" />
                <p className="text-sm font-medium text-foreground">Nothing waiting</p>
                <p className="text-xs text-muted-foreground">
                  Reminders for today&apos;s plan land here.
                </p>
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {reminders.map((reminder) => (
                  <motion.div
                    key={reminder.id}
                    layout={!reduceMotion}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={reduceMotion ? { duration: 0 } : settle}
                  >
                    <ReminderRow
                      reminder={reminder}
                      now={now}
                      highlighted={reminder.id === focusedReminderId}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            )}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ReminderRow({
  reminder,
  now,
  highlighted
}: {
  reminder: Reminder;
  now: number;
  highlighted: boolean;
}) {
  const held = heldLabel(reminder, now);
  const actions = buildReminderActions(reminder);

  return (
    <div
      className={cn(
        "border-b border-border px-3 py-2.5 last:border-b-0",
        highlighted && "bg-primary-soft/40",
        held?.startsWith("snoozed") && "opacity-55"
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-sm font-medium text-foreground">
          {reminder.taskTitle}
        </span>
        <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
          {held ?? relativeTime(reminder.createdAt, now)}
        </span>
      </div>
      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
        <span className="text-foreground/80">{reminder.title}</span> · {reminder.body}
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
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
    </div>
  );
}
