import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../utils/cn";
import { surfaceCard } from "../ui/Card";

type PanelProps = {
  title?: string;
  /** Leading glyph, rendered in the accent like the PageHeader eyebrow. */
  icon?: LucideIcon;
  /** Optional right-aligned header slot (e.g. a total or action). */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
};

/**
 * Titled surface card shared by the My Day modules. The heading deliberately
 * repeats the `PageHeader` eyebrow (accent glyph + micro caps) so a section
 * inside the page reads as a smaller instance of the page's own title, not as
 * a different kind of label.
 */
export function Panel({ title, icon: Icon, aside, className, children }: PanelProps) {
  return (
    <section
      className={cn(
        `${surfaceCard} p-5`,
        className
      )}
    >
      {title || aside ? (
        // Wraps rather than crushes: the `aside` slot carries a sentence-length
        // summary on some panels, and in a narrow canvas column a single
        // no-wrap row squeezed the heading down to an ellipsis.
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          {title ? (
            <h2 className="flex min-w-0 items-center gap-1.5 text-micro font-semibold uppercase text-muted-foreground">
              {Icon ? (
                <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              ) : null}
              {title}
            </h2>
          ) : (
            <span />
          )}
          {aside}
        </div>
      ) : null}
      {children}
    </section>
  );
}
