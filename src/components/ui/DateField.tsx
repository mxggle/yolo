import * as Popover from "@radix-ui/react-popover";
import {
  addMonths,
  addYears,
  eachDayOfInterval,
  endOfMonth,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  parseISO,
  startOfMonth,
  startOfWeek,
  endOfWeek
} from "date-fns";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight
} from "lucide-react";
import { useState } from "react";
import { cn } from "../../utils/cn";
import { CONTROL_HEIGHT, CONTROL_TEXT } from "./controlSize";
import { IconButton } from "./IconButton";

type DateFieldProps = {
  /** `YYYY-MM-DD`, or "" for empty. */
  value: string;
  onChange: (value: string) => void;
  label: string;
  /** Shown on the trigger when `value` is empty. */
  placeholder?: string;
  size?: "sm" | "md";
  className?: string;
  disabled?: boolean;
  /** Allow clearing back to "". */
  clearable?: boolean;
  startWeekOnMonday?: boolean;
};

const WEEKDAYS_SUN = ["S", "M", "T", "W", "T", "F", "S"];

function toDate(value: string): Date | null {
  if (!value) return null;
  const parsed = parseISO(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * The app's date picker.
 *
 * `<input type="date">` renders an OS calendar and an OS-formatted value that
 * ignores the app's locale, theme, and week-start setting. This draws both, so
 * a date on the History header looks like the rest of Yolo in either theme.
 */
export function DateField({
  value,
  onChange,
  label,
  placeholder = "Pick a date",
  size = "md",
  className,
  disabled,
  clearable,
  startWeekOnMonday = true
}: DateFieldProps) {
  const selected = toDate(value);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => startOfMonth(selected ?? new Date()));

  const weekStartsOn = startWeekOnMonday ? 1 : 0;
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn })
  });
  const weekdays = startWeekOnMonday
    ? [...WEEKDAYS_SUN.slice(1), WEEKDAYS_SUN[0]]
    : WEEKDAYS_SUN;

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setMonth(startOfMonth(selected ?? new Date()));
      }}
    >
      <Popover.Trigger
        aria-label={label}
        disabled={disabled}
        className={cn(
          "inline-flex items-center gap-2 rounded-md border border-input bg-surface text-foreground shadow-xs outline-none",
          "transition-[box-shadow,border-color,background-color] duration-fast",
          "hover:border-border-strong focus-visible:border-ring",
          "data-[state=open]:border-ring",
          "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60",
          CONTROL_HEIGHT[size],
          CONTROL_TEXT[size],
          size === "sm" ? "px-2.5" : "px-3",
          className
        )}
      >
        <CalendarDays className="h-4 w-4 shrink-0 text-subtle" aria-hidden="true" />
        <span className={cn("tabular-nums", !selected && "text-subtle")}>
          {selected ? format(selected, "EEE, d MMM yyyy") : placeholder}
        </span>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          className={cn(
            "z-50 w-[268px] rounded-lg border border-border bg-surface p-3 shadow-pop",
            "dark:ring-1 dark:ring-inset dark:ring-white/[0.05]",
            "data-[state=open]:animate-scale-in"
          )}
        >
          {/* Year steppers are not decoration: a birth date is decades from
              today, and month-only navigation makes reaching it dozens of
              clicks. */}
          <div className="mb-2 flex items-center justify-between gap-1">
            <div className="flex items-center">
              <IconButton
                icon={ChevronsLeft}
                label="Previous year"
                size="xs"
                onClick={() => setMonth(addYears(month, -1))}
              />
              <IconButton
                icon={ChevronLeft}
                label="Previous month"
                size="xs"
                onClick={() => setMonth(addMonths(month, -1))}
              />
            </div>
            <div className="text-sm font-semibold tracking-tight text-foreground">
              {format(month, "MMMM yyyy")}
            </div>
            <div className="flex items-center">
              <IconButton
                icon={ChevronRight}
                label="Next month"
                size="xs"
                onClick={() => setMonth(addMonths(month, 1))}
              />
              <IconButton
                icon={ChevronsRight}
                label="Next year"
                size="xs"
                onClick={() => setMonth(addYears(month, 1))}
              />
            </div>
          </div>

          <div className="grid grid-cols-7 gap-0.5">
            {weekdays.map((day, index) => (
              <div
                key={`${day}-${index}`}
                className="pb-1 text-center text-micro font-semibold uppercase text-subtle"
                aria-hidden="true"
              >
                {day}
              </div>
            ))}
            {days.map((day) => {
              const isSelected = selected ? isSameDay(day, selected) : false;
              const outside = !isSameMonth(day, month);
              return (
                <button
                  key={day.toISOString()}
                  type="button"
                  aria-label={format(day, "EEEE, d MMMM yyyy")}
                  aria-current={isToday(day) ? "date" : undefined}
                  onClick={() => {
                    onChange(format(day, "yyyy-MM-dd"));
                    setOpen(false);
                  }}
                  className={cn(
                    "relative h-8 rounded-md text-xs tabular-nums outline-none",
                    "transition-colors duration-fast",
                    isSelected
                      ? "bg-primary font-semibold text-primary-foreground"
                      : outside
                        ? "text-subtle hover:bg-muted"
                        : "text-foreground hover:bg-muted",
                    isToday(day) && !isSelected && "font-semibold text-primary"
                  )}
                >
                  {format(day, "d")}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
            <button
              type="button"
              onClick={() => {
                onChange(format(new Date(), "yyyy-MM-dd"));
                setOpen(false);
              }}
              className="rounded-md px-2 py-1 text-xs font-medium text-primary outline-none transition-colors duration-fast hover:bg-primary-soft"
            >
              Today
            </button>
            {clearable && value ? (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
                className="rounded-md px-2 py-1 text-xs font-medium text-muted-foreground outline-none transition-colors duration-fast hover:bg-muted hover:text-foreground"
              >
                Clear
              </button>
            ) : null}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
