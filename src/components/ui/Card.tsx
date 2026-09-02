import type { ReactNode } from "react";
import { cn } from "../../utils/cn";

/**
 * The one surface-block recipe.
 *
 * Elevation in this theme is carried by surface lightness plus a hairline, not
 * by shadow — especially in dark mode, where a long black shadow on a warm
 * charcoal canvas just smudges it. The inset white ring is what separates a
 * dark card from the dark canvas behind it; the shadow only confirms the lift.
 *
 * Import this instead of retyping the border/bg/shadow trio: three subtly
 * different copies of it is how a design system stops being one.
 */
export const surfaceCard =
  "rounded-xl border border-border bg-surface shadow-card dark:ring-1 dark:ring-inset dark:ring-white/[0.04]";

/** Hover treatment for cards that are themselves a control. */
export const surfaceCardInteractive =
  "transition-[box-shadow,border-color] duration-fast hover:border-border-strong hover:shadow-md";

type CardProps = {
  children: ReactNode;
  className?: string;
  /** Optional header content rendered above children */
  header?: ReactNode;
  /** Remove inner padding (for custom layouts) */
  flush?: boolean;
  /** Lift on hover (use for interactive cards) */
  interactive?: boolean;
};

export function Card({
  children,
  className,
  header,
  flush,
  interactive
}: CardProps) {
  return (
    <div
      className={cn(surfaceCard, interactive && surfaceCardInteractive, className)}
    >
      {header ? (
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          {header}
        </div>
      ) : null}
      <div className={cn(!flush && "p-4")}>{children}</div>
    </div>
  );
}

type CardHeaderProps = {
  title: ReactNode;
  action?: ReactNode;
  className?: string;
};

export function CardHeader({ title, action, className }: CardHeaderProps) {
  return (
    <div className={cn("flex items-center justify-between gap-2", className)}>
      <div className="text-sm font-semibold tracking-tight text-foreground">
        {title}
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}
