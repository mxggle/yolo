import { useEffect, useState, type ReactNode } from "react";
import { cn } from "../../utils/cn";
import { surfaceCard } from "../ui/Card";
import { Input } from "../ui/Field";
import { Switch } from "../ui/Switch";

/**
 * One block of settings inside a pane. The pane's own title lives in the page
 * header, so the title here is optional — used only when a pane needs to split
 * into more than one block.
 */
export function SettingsCard({
  title,
  description,
  children
}: {
  title?: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn(surfaceCard, "p-5")}>
      {title ? (
        <h2 className="text-sm font-semibold tracking-tight text-foreground">
          {title}
        </h2>
      ) : null}
      {description ? (
        <p className={cn("text-xs leading-relaxed text-muted-foreground", title && "mt-1.5")}>
          {description}
        </p>
      ) : null}
      <div className={cn(title || description ? "mt-4" : undefined)}>{children}</div>
    </section>
  );
}

/**
 * A setting whose control is a choice rather than a switch. Same rhythm as
 * `SettingRow` — label, hint, control on the right — so a section made of both
 * reads as one list.
 */
export function ChoiceRow({
  label,
  hint,
  children
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <div className="text-sm font-medium text-foreground">{label}</div>
        {hint ? (
          <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
        ) : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SettingRow({
  label,
  hint,
  value,
  onChange
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <div className="text-sm font-medium text-foreground">{label}</div>
        {hint ? (
          <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>
        ) : null}
      </div>
      <Switch checked={value} onChange={onChange} label={label} />
    </div>
  );
}

/**
 * A number input that commits on blur/Enter instead of every keystroke, so
 * clearing the field to retype doesn't instantly write 0 (or snap back to a
 * clamped value) mid-edit. Invalid or empty input falls back on commit.
 */
export function DeferredNumberInput({
  value,
  min,
  max,
  fallback,
  onCommit
}: {
  value: number;
  min?: number;
  max?: number;
  fallback: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  // Follow external changes (e.g. another surface updates the setting), but
  // never while the user is typing.
  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);

  function commit() {
    setFocused(false);
    const parsed = Number(draft);
    let next =
      draft.trim() !== "" && Number.isFinite(parsed) ? Math.round(parsed) : fallback;
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    setDraft(String(next));
    if (next !== value) onCommit(next);
  }

  return (
    <Input
      type="number"
      min={min}
      max={max}
      value={draft}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={() => setFocused(true)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
    />
  );
}
