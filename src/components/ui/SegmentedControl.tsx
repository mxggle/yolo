import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { motion, useReducedMotion } from "framer-motion";
import { useId } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "../../utils/cn";
import { settle } from "../../utils/motion";
import { CONTROL_HEIGHT } from "./controlSize";

type Segment<T extends string> = {
  value: T;
  label: string;
  icon?: LucideIcon;
};

type SegmentedControlProps<T extends string> = {
  segments: Segment<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  size?: "sm" | "md";
  /** Accessible name for the group. Without one the control is just a row of
   *  unrelated toggles to a screen reader. */
  label?: string;
};

export function SegmentedControl<T extends string>({
  segments,
  value,
  onChange,
  className,
  size = "md",
  label
}: SegmentedControlProps<T>) {
  const layoutId = useId();
  const reduce = useReducedMotion();

  return (
    <ToggleGroup.Root
      type="single"
      aria-label={label}
      value={value}
      onValueChange={(next) => {
        // Radix emits "" when re-clicking the active item; ignore deselection.
        if (next) onChange(next as T);
      }}
      className={cn(
        // Height is driven by the shared control scale so this lines up with
        // the buttons and selects it shares a toolbar with; the track's own
        // padding and hairline are subtracted from the pill inside.
        "inline-flex items-center gap-0.5 rounded-lg border border-border bg-muted/70 p-[3px]",
        CONTROL_HEIGHT[size],
        className
      )}
    >
      {segments.map((segment) => {
        const active = segment.value === value;
        const Icon = segment.icon;
        return (
          <ToggleGroup.Item
            key={segment.value}
            value={segment.value}
            className={cn(
              "relative inline-flex h-full items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium outline-none",
              "transition-colors duration-fast",
              active
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {active ? (
              <motion.span
                layoutId={layoutId}
                transition={reduce ? { duration: 0 } : { ...settle, duration: 0.24 }}
                className="absolute inset-0 rounded-md bg-surface shadow-sm ring-1 ring-inset ring-border"
              />
            ) : null}
            {Icon ? <Icon className="relative z-10 h-3.5 w-3.5" aria-hidden="true" /> : null}
            <span className="relative z-10">{segment.label}</span>
          </ToggleGroup.Item>
        );
      })}
    </ToggleGroup.Root>
  );
}
