import * as SelectPrimitive from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../utils/cn";
import { CONTROL_HEIGHT, CONTROL_TEXT } from "./controlSize";

export type SelectOption<T extends string> = {
  value: T;
  label: string;
  /** Optional leading swatch/icon — used for category colors. */
  adornment?: ReactNode;
  disabled?: boolean;
  /** Secondary line under the label — a one-line "what is this". */
  description?: string;
  /**
   * Section heading this option belongs under. Options carrying the same group
   * are rendered together, in first-seen order; ungrouped lists are unchanged.
   */
  group?: string;
};

type SelectMenuProps<T extends string> = {
  value: T;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  /** Accessible name. Required — a bare select is unreadable to screen readers. */
  label: string;
  placeholder?: string;
  size?: "sm" | "md";
  className?: string;
  disabled?: boolean;
  /** Match the trigger's width to the widest option instead of the container. */
  fitContent?: boolean;
};

/** Bucket options by `group`, preserving first-seen order (`""` = ungrouped). */
function groupOptions<T extends string>(
  options: SelectOption<T>[]
): [string, SelectOption<T>[]][] {
  const groups = new Map<string, SelectOption<T>[]>();
  for (const option of options) {
    const key = option.group ?? "";
    const bucket = groups.get(key);
    if (bucket) bucket.push(option);
    else groups.set(key, [option]);
  }
  return [...groups.entries()];
}

/**
 * The app's select control.
 *
 * A native `<select>` draws its popup with OS chrome that no stylesheet can
 * reach — on a desktop app that is the single most obvious "unfinished" tell.
 * This renders the list itself (Radix Select), so the menu matches every other
 * surface while keeping native keyboard behaviour: typeahead, arrow keys,
 * Home/End, Escape.
 */
export function SelectMenu<T extends string>({
  value,
  onChange,
  options,
  label,
  placeholder = "Select…",
  size = "md",
  className,
  disabled,
  fitContent
}: SelectMenuProps<T>) {
  const selected = options.find((option) => option.value === value);

  return (
    <SelectPrimitive.Root
      value={value}
      onValueChange={(next) => onChange(next as T)}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        aria-label={label}
        className={cn(
          "group inline-flex items-center justify-between gap-2 rounded-md border border-input bg-surface text-foreground shadow-xs outline-none",
          "transition-[box-shadow,border-color,background-color] duration-fast",
          "hover:border-border-strong",
          "focus-visible:border-ring",
          "data-[state=open]:border-ring",
          "data-[placeholder]:text-subtle",
          "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60",
          CONTROL_HEIGHT[size],
          CONTROL_TEXT[size],
          size === "sm" ? "px-2.5" : "px-3",
          fitContent ? "w-auto" : "w-full",
          className
        )}
      >
        {/* The ellipsis has to live on the text itself: `truncate` on the flex
            row never applied (its children are flex items, not inline content),
            so a long category name was hard-clipped mid-glyph — and without
            `min-w-0` on the value it did not shrink at all. */}
        <span className="flex min-w-0 items-center gap-2">
          {selected?.adornment}
          <span className="min-w-0 truncate">
            <SelectPrimitive.Value placeholder={placeholder} />
          </span>
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown
            className="h-4 w-4 shrink-0 text-subtle transition-transform duration-fast group-data-[state=open]:rotate-180"
            aria-hidden="true"
          />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>

      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          className={cn(
            // Never wider than the space Radix measured for it: a long option
            // label otherwise grew the popup past the window edge.
            "z-50 max-h-72 min-w-[--radix-select-trigger-width] max-w-[--radix-select-content-available-width] overflow-hidden rounded-lg border border-border bg-surface p-1 shadow-pop",
            "dark:ring-1 dark:ring-inset dark:ring-white/[0.05]",
            "data-[state=open]:animate-scale-in",
            "data-[side=top]:origin-bottom data-[side=bottom]:origin-top"
          )}
        >
          <SelectPrimitive.Viewport className="p-0.5">
            {groupOptions(options).map(([group, items]) => (
              <SelectPrimitive.Group key={group}>
                {group ? (
                  <SelectPrimitive.Label className="px-2.5 pb-1 pt-2 text-xs font-medium text-subtle">
                    {group}
                  </SelectPrimitive.Label>
                ) : null}
                {items.map((option) => (
                  <SelectPrimitive.Item
                    key={option.value}
                    value={option.value}
                    disabled={option.disabled}
                    className={cn(
                      "relative flex cursor-pointer select-none items-center gap-2 rounded-md py-1.5 pl-2.5 pr-8 text-sm text-foreground outline-none",
                      "transition-colors duration-fast",
                      // Radix drives the keyboard cursor with data-highlighted, not
                      // DOM focus, so the highlight *is* the focus affordance here.
                      "data-[highlighted]:bg-muted data-[highlighted]:text-foreground",
                      "data-[disabled]:pointer-events-none data-[disabled]:opacity-40"
                    )}
                  >
                    {option.adornment}
                    <span className="min-w-0">
                      <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
                      {option.description ? (
                        <span className="block truncate text-xs text-subtle">
                          {option.description}
                        </span>
                      ) : null}
                    </span>
                    <SelectPrimitive.ItemIndicator className="absolute right-2.5">
                      <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    </SelectPrimitive.ItemIndicator>
                  </SelectPrimitive.Item>
                ))}
              </SelectPrimitive.Group>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
