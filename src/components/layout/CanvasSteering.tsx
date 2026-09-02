import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect } from "react";
import { useTaskStore } from "../../stores/taskStore";
import { useUiStore } from "../../stores/uiStore";
import type { CanvasRoute } from "../../services/ai/assistant/viewIntent";
import { settle } from "../../utils/motion";

const ROUTE_LABELS: Record<CanvasRoute, string> = {
  today: "Today",
  plan: "Plan",
  backlog: "Backlog",
  "my-day": "My Day",
  history: "History",
  life: "Life"
};

/**
 * The visible half of canvas steering (W2). The store has already moved the
 * canvas by the time this renders; this is the *explanation* — a brief marker
 * in the canvas's top strip plus a polite live-region announcement, so a jump
 * the user did not ask for never happens silently.
 *
 * One animation layer: a short fade with a 4px rise, the same entrance the
 * route transition uses. No pulse, no loop, nothing stacked on top.
 */
export function CanvasSteering() {
  const intent = useUiStore((state) => state.viewIntent);
  const setSelectedDate = useTaskStore((state) => state.setSelectedDate);
  const reduceMotion = useReducedMotion();

  // A steer that names a day also moves the day the app is looking at, which is
  // what the date-driven pages (History, Life) read.
  const date = intent?.date;
  useEffect(() => {
    if (date) void setSelectedDate(date);
  }, [date, setSelectedDate]);

  const label = intent ? ROUTE_LABELS[intent.route] : null;

  return (
    <>
      {/* Always mounted so the announcement is a *change* to a live region
          rather than a region appearing — screen readers ignore the latter. */}
      <div aria-live="polite" className="sr-only">
        {intent && label ? `Switched to ${label}: ${intent.reason}.` : ""}
      </div>
      <AnimatePresence>
        {intent && label ? (
          <motion.div
            key={`${intent.route}-${intent.reason}`}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ ...settle, duration: 0.2 }}
            aria-hidden="true"
            className="pointer-events-none relative z-10 flex min-w-0 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] text-muted-foreground shadow-xs"
          >
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
            <span className="truncate">
              Switched to {label} · {intent.reason}
            </span>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
