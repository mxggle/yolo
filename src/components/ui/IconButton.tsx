import type { LucideIcon } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "../../utils/cn";
import { CONTROL_ICON, CONTROL_SQUARE } from "./controlSize";
import { Tooltip } from "./Tooltip";

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  icon: LucideIcon;
  /** Accessible name. Required — an icon alone names nothing. */
  label: string;
  /** `xs` is for icon rails nested inside another control; it is intentionally
   *  off the shared row scale (see controlSize.ts). */
  size?: "xs" | "sm" | "md";
  variant?: "ghost" | "secondary";
  /** Hover hint. Defaults to `label`; pass `false` where the button already
   *  sits beside its own caption and a bubble would just be noise. */
  tooltip?: string | false;
  tooltipSide?: "top" | "right" | "bottom" | "left";
};

/**
 * Icon-only button.
 *
 * The hint is the app's own tooltip, never the native `title` attribute: the OS
 * bubble waits about a second, can't be styled, and — because it is drawn at
 * the pointer with no collision handling — lands on top of whatever menu or
 * popover the button lives in.
 */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  function IconButton(
    {
      icon: Icon,
      label,
      size = "md",
      variant = "ghost",
      tooltip,
      tooltipSide = "top",
      className,
      ...props
    },
    ref
  ) {
    const button = (
      <button
        ref={ref}
        type="button"
        aria-label={label}
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-md outline-none",
          "transition-[background-color,color,box-shadow,border-color] duration-fast",
          "disabled:pointer-events-none disabled:opacity-40",
          CONTROL_SQUARE[size],
          variant === "ghost" &&
            "text-muted-foreground hover:bg-muted hover:text-foreground active:bg-muted/80",
          variant === "secondary" &&
            "border border-border bg-surface text-foreground shadow-xs hover:border-border-strong hover:bg-surface-2 active:bg-muted",
          className
        )}
        {...props}
      >
        <Icon className={CONTROL_ICON[size]} aria-hidden="true" />
      </button>
    );

    // A disabled button gets no pointer events, so a tooltip on it would never
    // fire — skip the wrapper rather than shipping a hint that can't show.
    if (tooltip === false || props.disabled) return button;

    return (
      <Tooltip content={tooltip ?? label} side={tooltipSide}>
        {button}
      </Tooltip>
    );
  }
);
