import { ReminderAlert } from "../reminders/ReminderAlert";
import { ToastViewport } from "./ToastViewport";

/**
 * The bottom-right corner, with one owner.
 *
 * Two different things want this spot and they are not the same kind of thing:
 *
 *   toasts     transient feedback ("copied", "saved") — they appear, they go
 *   reminder   a standing request for a decision — it stays until answered
 *
 * Conflating them is what produced the old leaning stack of reminder cards.
 * Here they are separated and given an order that reflects it: the reminder is
 * pinned to the bottom as the stable anchor, and short-lived toasts come and go
 * *above* it, so the one thing the user has to act on never gets shoved around
 * by a "copied to clipboard".
 */
export function NotificationCorner() {
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[360px] flex-col items-stretch gap-2">
      <ToastViewport />
      <ReminderAlert />
    </div>
  );
}
