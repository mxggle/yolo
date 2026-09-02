import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../utils/cn";
import { surfaceCard } from "./Card";

type PageHeaderProps = {
  icon?: LucideIcon;
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
};

export function PageHeader({
  icon: Icon,
  eyebrow,
  title,
  description,
  actions
}: PageHeaderProps) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? (
          <div className="flex items-center gap-1.5 text-micro font-semibold uppercase text-muted-foreground">
            {Icon ? <Icon className="h-3.5 w-3.5 text-primary" /> : null}
            {eyebrow}
          </div>
        ) : null}
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
          {title}
        </h1>
        {description ? (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {/* Wraps rather than overflows: the actions slot can carry a cluster
          (My Day passes a date navigator *and* Share, ~280px) and this header
          lives inside the Canvas column, which is regularly under 340px. */}
      {actions ? (
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Section card used on settings/detail pages — a titled surface block. Shares
 * `surfaceCard` with <Card> so the two never drift apart; only the padding and
 * the built-in title row differ.
 */
export function SettingsSection({
  icon: Icon,
  title,
  description,
  children
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn(surfaceCard, "p-5")}>
      <div className="flex items-center gap-2">
        {Icon ? (
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <Icon className="h-4 w-4" />
          </div>
        ) : null}
        <h2 className="text-sm font-semibold tracking-tight text-foreground">
          {title}
        </h2>
      </div>
      {description ? (
        <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      ) : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}
