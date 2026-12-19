import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useUiStore } from "../../stores/uiStore";
import type { ToastKind, ToastMessage } from "../../stores/uiStore";
import { cn } from "../../utils/cn";
import { settle } from "../../utils/motion";
import { Button } from "./Button";

const kindConfig: Record<ToastKind, { icon: typeof Info; iconClass: string }> = {
  info: { icon: Info, iconClass: "text-primary" },
  success: { icon: CheckCircle2, iconClass: "text-success" },
  error: { icon: AlertCircle, iconClass: "text-destructive" }
};

/**
 * Transient feedback only — "copied", "saved", "that failed". A plain column,
 * oldest at the top, newest nearest the corner.
 *
 * This used to be an elaborate collapsing pile with peek strips and a
 * hover-to-fan-out interaction, built to cope with several *reminders* landing
 * at once. Reminders no longer come through here — they have their own inbox
 * and a single card (`ReminderAlert`) — and without them the pile has nothing
 * to manage: acknowledgements neither need to be counted nor fanned out, they
 * need to be read once and forgotten. So the machinery is gone.
 *
 * Positioning belongs to `NotificationCorner`, which owns the corner these
 * share with the reminder card.
 */
export function ToastViewport() {
  const toasts = useUiStore((state) => state.toasts);
  const dismissToast = useUiStore((state) => state.dismissToast);
  const reduceMotion = useReducedMotion();
  const transition = reduceMotion ? { duration: 0 } : settle;

  return (
    <div
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      className="flex flex-col items-stretch gap-2"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            layout={!reduceMotion}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 16 }}
            transition={transition}
          >
            <ToastCard toast={toast} onDismiss={() => dismissToast(toast.id)} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

function ToastCard({ toast, onDismiss }: { toast: ToastMessage; onDismiss: () => void }) {
  const dismissToast = useUiStore((state) => state.dismissToast);
  const { icon: Icon, iconClass } = kindConfig[toast.kind];

  return (
    <div className="pointer-events-auto rounded-xl border border-border bg-surface p-3 shadow-pop dark:ring-1 dark:ring-inset dark:ring-white/[0.05]">
      <div className="flex items-start gap-2.5">
        <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", iconClass)} />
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
          className="-mr-1 -mt-1 shrink-0 rounded-md p-1 text-muted-foreground outline-none transition hover:bg-muted hover:text-foreground focus-visible:shadow-ring"
          aria-label="Dismiss notification"
        >
          <X className="h-3.5 w-3.5" />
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
