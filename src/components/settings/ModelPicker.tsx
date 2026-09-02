import * as Popover from "@radix-ui/react-popover";
import { AlertCircle, Check, ChevronDown, Loader2, RefreshCw, Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { listModels, type ModelOption } from "../../services/ai/modelDirectory";
import { getProvider } from "../../services/ai/providerCatalog";
import type { AiSettings } from "../../services/ai/providers";
import { Tooltip } from "../ui/Tooltip";
import { CONTROL_HEIGHT, CONTROL_TEXT } from "../ui/controlSize";
import { cn } from "../../utils/cn";

type ModelPickerProps = {
  settings: AiSettings;
  value: string;
  onChange: (model: string) => void;
  label: string;
  /** Shown when `value` is empty — what the app will use instead. */
  autoLabel?: string;
  disabled?: boolean;
};

type LoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; models: ModelOption[] }
  | { status: "error"; message: string };

/**
 * Model chooser that asks the provider what it serves.
 *
 * Typing a model id from memory is the single most error-prone step in a
 * bring-your-own-key setup — ids change, and a typo surfaces as an opaque 404
 * mid-conversation. So the list is fetched from the provider on open, filtered
 * by search, and a free-typed id is still accepted for models the endpoint
 * doesn't advertise (proxies, private deployments).
 */
export function ModelPicker({
  settings,
  value,
  onChange,
  label,
  autoLabel,
  disabled
}: ModelPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [state, setState] = useState<LoadState>({ status: "idle" });
  const [highlight, setHighlight] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const providerKey = `${settings.aiProvider}|${settings.aiBaseUrl}|${settings.aiApiKey}`;

  // A provider/key change invalidates whatever list is on screen.
  useEffect(() => {
    setState({ status: "idle" });
  }, [providerKey]);

  async function load(force = false) {
    setState({ status: "loading" });
    try {
      const models = await listModels(settings, { force });
      setState({ status: "ready", models });
    } catch (error) {
      setState({
        status: "error",
        message: error instanceof Error ? error.message : String(error)
      });
    }
  }

  useEffect(() => {
    if (open && state.status === "idle") void load();
    // `load` closes over the current settings; re-running on open is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, state.status]);

  const models = state.status === "ready" ? state.models : [];
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle.length === 0) return models;
    return models.filter(
      (model) =>
        model.id.toLowerCase().includes(needle) ||
        (model.label ?? "").toLowerCase().includes(needle)
    );
  }, [models, query]);

  const typed = query.trim();
  const canUseTyped = typed.length > 0 && !models.some((model) => model.id === typed);

  /**
   * The rows exactly as they render, in order — the keyboard cursor walks this,
   * so "the third row down" means the same thing to the arrow keys as it does
   * to the eye (including the leading "Auto" row and the trailing custom id).
   */
  const rows = useMemo(() => {
    const list: { value: string; key: string }[] = [];
    if (autoLabel && state.status === "ready" && query.trim().length === 0) {
      list.push({ value: "", key: "__auto__" });
    }
    for (const model of filtered) list.push({ value: model.id, key: model.id });
    if (canUseTyped) list.push({ value: typed, key: `__typed__${typed}` });
    return list;
  }, [autoLabel, canUseTyped, filtered, query, state.status, typed]);

  // Typing re-filters the list under the cursor, so park it back on the first
  // row rather than leaving it pointing at whatever is now in that slot.
  useEffect(() => {
    setHighlight(0);
  }, [query, state.status]);

  // Opening lands the cursor on what is currently selected, so Enter re-picks
  // the current model instead of silently switching to the top of the list.
  useEffect(() => {
    if (!open) return;
    const index = rows.findIndex((row) => row.value === value);
    if (index >= 0) setHighlight(index);
    // Only on open: after that the cursor belongs to the keyboard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, state.status]);

  // Keep the cursor in view when it walks past either end of the scroll box.
  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector('[data-highlighted="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [highlight, open]);

  function choose(model: string) {
    onChange(model);
    setOpen(false);
    setQuery("");
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (rows.length === 0) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setHighlight((index) => (index + step + rows.length) % rows.length);
      return;
    }
    if (event.key === "Home" && rows.length > 0) {
      event.preventDefault();
      setHighlight(0);
      return;
    }
    if (event.key === "End" && rows.length > 0) {
      event.preventDefault();
      setHighlight(rows.length - 1);
      return;
    }
    if (event.key === "Enter") {
      const row = rows[highlight];
      if (row) {
        event.preventDefault();
        choose(row.value);
      } else if (canUseTyped) {
        event.preventDefault();
        choose(typed);
      }
    }
  }

  const provider = getProvider(settings.aiProvider);
  const triggerLabel =
    value.trim().length > 0
      ? value
      : autoLabel ?? (provider.defaultModel || "Select a model");

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        aria-label={label}
        disabled={disabled}
        className={cn(
          "group inline-flex w-full items-center justify-between gap-2 rounded-md border border-input bg-surface px-3 text-foreground shadow-xs outline-none",
          "transition-[box-shadow,border-color,background-color] duration-fast",
          "hover:border-border-strong focus-visible:border-ring data-[state=open]:border-ring",
          "disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-60",
          CONTROL_HEIGHT.md,
          CONTROL_TEXT.md
        )}
      >
        <span
          className={cn(
            "min-w-0 truncate text-left",
            value.trim().length === 0 && "text-subtle"
          )}
        >
          {triggerLabel}
        </span>
        <ChevronDown
          className="h-4 w-4 shrink-0 text-subtle transition-transform duration-fast group-data-[state=open]:rotate-180"
          aria-hidden="true"
        />
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
          className={cn(
            "z-50 w-[var(--radix-popover-trigger-width)] min-w-64 overflow-hidden rounded-lg border border-border bg-surface shadow-pop",
            "dark:ring-1 dark:ring-inset dark:ring-white/[0.05]",
            "data-[state=open]:animate-scale-in"
          )}
        >
          <div className="flex items-center gap-2 border-b border-border px-2.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-subtle" aria-hidden="true" />
            <input
              ref={inputRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search models, or type an id"
              // The list is the thing being driven, so the search box announces
              // it: arrow keys move a cursor there, not focus.
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={
                rows[highlight] ? `${listId}-${highlight}` : undefined
              }
              aria-autocomplete="list"
              className="h-9 w-full bg-transparent text-sm text-foreground outline-none placeholder:text-subtle"
            />
            {/* The app tooltip, not `title`: the OS bubble is drawn at the
                pointer with no collision handling, so it dropped straight on
                top of the model list this button sits above. */}
            <Tooltip content="Refresh model list" side="top">
              <button
                type="button"
                aria-label="Refresh model list"
                onClick={() => void load(true)}
                className="rounded-md p-1 text-subtle outline-none transition-colors duration-fast hover:text-foreground focus-visible:shadow-ring"
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", state.status === "loading" && "animate-spin")}
                  aria-hidden="true"
                />
              </button>
            </Tooltip>
          </div>

          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={label}
            className="max-h-64 overflow-y-auto p-1"
          >
            {state.status === "loading" ? (
              <p className="flex items-center gap-2 px-2.5 py-3 text-sm text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Loading models…
              </p>
            ) : null}

            {state.status === "error" ? (
              <div className="px-2.5 py-3 text-sm">
                <p className="flex items-start gap-2 text-muted-foreground">
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive"
                    aria-hidden="true"
                  />
                  <span>{state.message}</span>
                </p>
                <button
                  type="button"
                  onClick={() => void load(true)}
                  className="mt-2 text-xs font-medium text-primary outline-none hover:underline focus-visible:shadow-ring"
                >
                  Try again
                </button>
              </div>
            ) : null}

            {state.status === "ready" && filtered.length === 0 && !canUseTyped ? (
              <p className="px-2.5 py-3 text-sm text-muted-foreground">
                This endpoint listed no chat models.
              </p>
            ) : null}

            {rows.map((row, index) => {
              const model = filtered.find((item) => item.id === row.value);
              const isAuto = row.key === "__auto__";
              const isTyped = row.key.startsWith("__typed__");
              return (
                <ModelRow
                  key={row.key}
                  id={`${listId}-${index}`}
                  title={
                    isAuto
                      ? (autoLabel as string)
                      : isTyped
                        ? `Use “${typed}”`
                        : model?.label ?? row.value
                  }
                  subtitle={
                    isTyped ? "Custom model id" : model?.label ? model.id : undefined
                  }
                  selected={row.value === value}
                  highlighted={index === highlight}
                  onHighlight={() => setHighlight(index)}
                  onSelect={() => choose(row.value)}
                />
              );
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ModelRow({
  id,
  title,
  subtitle,
  selected,
  highlighted,
  onHighlight,
  onSelect
}: {
  id: string;
  title: string;
  subtitle?: string;
  selected: boolean;
  highlighted: boolean;
  onHighlight: () => void;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      id={id}
      role="option"
      aria-selected={selected}
      // Focus stays in the search box, so the wash *is* the cursor here — and
      // pointing at a row moves it, so mouse and keyboard never disagree about
      // what Enter would pick.
      data-highlighted={highlighted ? "true" : undefined}
      onMouseMove={onHighlight}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm text-foreground outline-none",
        "transition-colors duration-fast",
        highlighted && "bg-muted"
      )}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate">{title}</span>
        {subtitle ? (
          <span className="block truncate text-xs text-subtle">{subtitle}</span>
        ) : null}
      </span>
      {selected ? (
        <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
      ) : null}
    </button>
  );
}
