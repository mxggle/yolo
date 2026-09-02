import * as Popover from "@radix-ui/react-popover";
import { Clock, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "../../utils/cn";
import { CONTROL_HEIGHT, CONTROL_TEXT } from "./controlSize";

type TimeFieldProps = {
  /** 24-hour `HH:mm`, or "" for empty. */
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  size?: "sm" | "md";
  className?: string;
  disabled?: boolean;
  clearable?: boolean;
  /** Popup granularity in minutes. */
  step?: number;
};

function buildOptions(step: number): string[] {
  const options: string[] = [];
  for (let minutes = 0; minutes < 24 * 60; minutes += step) {
    const hour = String(Math.floor(minutes / 60)).padStart(2, "0");
    const minute = String(minutes % 60).padStart(2, "0");
    options.push(`${hour}:${minute}`);
  }
  return options;
}

/** Accepts `9`, `930`, `9:3`, `09:30` — anything a person actually types. */
export function normalizeTimeInput(raw: string): string | null {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return "";
  let hour: number;
  let minute: number;
  if (digits.length <= 2) {
    hour = Number(digits);
    minute = 0;
  } else if (digits.length === 3) {
    hour = Number(digits.slice(0, 1));
    minute = Number(digits.slice(1));
  } else {
    hour = Number(digits.slice(0, 2));
    minute = Number(digits.slice(2, 4));
  }
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

/**
 * The app's time control.
 *
 * `<input type="time">` shows OS spinners and an OS clock popup, and its
 * 12/24-hour format follows the machine rather than the app. This keeps a
 * plain typable text field (fast for people who know the time they want) and
 * offers a scrollable list for people who don't.
 */
export function TimeField({
  value,
  onChange,
  label,
  placeholder = "--:--",
  size = "md",
  className,
  disabled,
  clearable,
  step = 15
}: TimeFieldProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const listRef = useRef<HTMLDivElement>(null);
  const options = buildOptions(step);

  useEffect(() => setDraft(value), [value]);

  // Open onto the current value rather than at midnight.
  useEffect(() => {
    if (!open || !listRef.current) return;
    const index = options.findIndex((option) => option >= (value || "09:00"));
    listRef.current.scrollTop = Math.max(0, (index - 2) * 32);
  }, [open, value, options]);

  const commit = (raw: string) => {
    const normalized = normalizeTimeInput(raw);
    if (normalized === null) {
      setDraft(value);
      return;
    }
    onChange(normalized);
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <div
        className={cn(
          "group relative inline-flex items-center rounded-md border border-input bg-surface shadow-xs",
          "transition-[box-shadow,border-color] duration-fast",
          "hover:border-border-strong",
          "focus-within:border-ring",
          disabled && "cursor-not-allowed bg-muted opacity-60",
          CONTROL_HEIGHT[size],
          className
        )}
      >
        <Clock
          className="pointer-events-none absolute left-2.5 h-4 w-4 text-subtle"
          aria-hidden="true"
        />
        <input
          aria-label={label}
          inputMode="numeric"
          disabled={disabled}
          value={draft}
          placeholder={placeholder}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={(event) => commit(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit(draft);
            }
          }}
          className={cn(
            "w-full min-w-0 bg-transparent pl-8 pr-14 tabular-nums text-foreground outline-none placeholder:text-subtle",
            CONTROL_TEXT[size]
          )}
        />
        {clearable && value ? (
          <button
            type="button"
            aria-label={`Clear ${label}`}
            onClick={() => onChange("")}
            className="absolute right-7 rounded p-0.5 text-subtle opacity-0 outline-none transition-opacity duration-fast hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
          >
            <X className="h-3 w-3" />
          </button>
        ) : null}
        <Popover.Trigger
          aria-label={`Choose ${label} from a list`}
          disabled={disabled}
          className="absolute right-0 flex h-full w-7 items-center justify-center rounded-r-md text-subtle outline-none transition-colors duration-fast hover:text-foreground"
        >
          <svg viewBox="0 0 10 6" className="h-2 w-2.5 fill-current" aria-hidden="true">
            <path d="M0 0h10L5 6z" />
          </svg>
        </Popover.Trigger>
      </div>

      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          onOpenAutoFocus={(event) => event.preventDefault()}
          className={cn(
            "z-50 w-[112px] rounded-lg border border-border bg-surface p-1 shadow-pop",
            "dark:ring-1 dark:ring-inset dark:ring-white/[0.05]",
            "data-[state=open]:animate-scale-in"
          )}
        >
          <div ref={listRef} className="max-h-60 overflow-y-auto">
            {options.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => {
                  onChange(option);
                  setOpen(false);
                }}
                className={cn(
                  "flex h-8 w-full items-center rounded-md px-2.5 text-xs tabular-nums outline-none",
                  "transition-colors duration-fast",
                  option === value
                    ? "bg-primary-soft font-semibold text-primary-soft-foreground"
                    : "text-foreground hover:bg-muted"
                )}
              >
                {option}
              </button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
