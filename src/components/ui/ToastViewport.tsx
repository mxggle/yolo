import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useSingleColumn } from "../../hooks/useShellLayout";
import { useUiStore } from "../../stores/uiStore";
import type { ToastKind, ToastMessage } from "../../stores/uiStore";
import { cn } from "../../utils/cn";
import { settle } from "../../utils/motion";
import { Button } from "./Button";
import { surfaceCard } from "./Card";

const kindConfig: Record<ToastKind, { icon: typeof Info; iconClass: string }> = {
  info: { icon: Info, iconClass: "text-primary" },
  success: { icon: CheckCircle2, iconClass: "text-success" },
  error: { icon: AlertCircle, iconClass: "text-destructive" }
};

/** How many reminders stay on screen as full cards before the rest roll up. */
const MAX_VISIBLE = 3;

/** Distance kept from the window edges. */
const EDGE = 16;
/** Extra bottom clearance when the thread fills the window (single column),
 *  so the stack rides above the composer instead of landing on its send key. */
const COMPOSER_CLEARANCE = 96;

/**
 * Bottom-right notification stack.
 *
 * Two rules keep it out of the way of the app it is reporting on:
 *
 *  - It never covers a primary control. It sits in the bottom-right corner,
 *    which is the Canvas column's corner: the Thread column (and its composer)
 *    is on the *left* of the shell now, so two columns need no offset at all,
 *    and the floating launcher it used to ride above is gone. Only when one
 *    column is showing the thread does it step up over the composer.
 *  - It never covers *itself*. Only the newest few reminders render, as plain
 *    stacked cards in normal flow; older ones roll up into a count. The
 *    previous version fanned measured, absolutely-positioned cards out of a
 *    pile, which collided whenever a card's measured height was stale.
 */
export function ToastViewport() {
  const toasts = useUiStore((state) => state.toasts);
  const dismissToast = useUiStore((state) => state.dismissToast);
  const dismissAllToasts = useUiStore((state) => state.dismissAllToasts);
  const shellPane = useUiStore((state) => state.shellPane);
  const singleColumn = useSingleColumn();
  const reduceMotion = useReducedMotion();
  const overComposer = singleColumn && shellPane === "thread";

  const count = toasts.length;
  const visible = toasts.slice(-MAX_VISIBLE);
  const hiddenCount = count - visible.length;
  const transition = reduceMotion ? { duration: 0 } : settle;

  return (
    <div
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      style={{ right: EDGE, bottom: overComposer ? COMPOSER_CLEARANCE : EDGE }}
      className="pointer-events-none fixed z-50 flex w-[352px] max-w-[calc(100vw-2rem)] flex-col items-stretch gap-2"
    >
      <AnimatePresence initial={false}>
        {count > 1 ? (
          <motion.div
            key="toast-header"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={transition}
            className="pointer-events-auto flex items-center justify-between gap-2 self-end rounded-full border border-border bg-surface py-1 pl-3 pr-1 text-xs shadow-sm"
          >
            <span className="font-medium tabular-nums text-muted-foreground">
              {hiddenCount > 0 ? `${count} reminders · ${hiddenCount} more` : `${count} reminders`}
            </span>
            <button
              type="button"
              onClick={dismissAllToasts}
              className="rounded-full px-2 py-0.5 font-medium text-muted-foreground outline-none transition-colors duration-fast hover:bg-muted hover:text-foreground"
            >
              Clear all
            </button>
          </motion.div>
        ) : null}

        {visible.map((toast) => (
          <motion.div
            key={toast.id}
            layout={reduceMotion ? false : "position"}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, x: 12, transition: { duration: 0.16, ease: "easeOut" } }}
            transition={transition}
            className="pointer-events-auto"
          >
            <ToastCard toast={toast} onDismiss={() => dismissToast(toast.id)} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function ToastCard({
  toast,
  onDismiss
}: {
  toast: ToastMessage;
  onDismiss: () => void;
}) {
  const dismissToast = useUiStore((state) => state.dismissToast);
  const { icon: Icon, iconClass } = kindConfig[toast.kind];

  return (
    <div className={cn(surfaceCard, "p-3 shadow-pop")}>
      <div className="flex items-start gap-2.5">
        <Icon
          className={cn("mt-0.5 h-4 w-4 shrink-0", iconClass)}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium text-foreground">{toast.title}</div>
          {toast.description ? (
            <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              {toast.description}
            </div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="-mr-1 -mt-1 shrink-0 rounded-md p-1 text-muted-foreground outline-none transition-colors duration-fast hover:bg-muted hover:text-foreground"
          aria-label={`Dismiss: ${toast.title}`}
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      {toast.actions?.length ? (
        <div className="mt-2.5 flex flex-wrap justify-end gap-1.5">
          {toast.actions.map((action) => (
            <Button
              key={action.label}
              type="button"
              size="sm"
              variant={action.variant ?? "secondary"}
              onClick={() => {
                dismissToast(toast.id);
                void action.onClick();
              }}
            >
              {action.label}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
