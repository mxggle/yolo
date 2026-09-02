import { motion, useReducedMotion } from "framer-motion";
import { MonitorCog } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "../../utils/cn";
import { settle } from "../../utils/motion";
import { PageHeader } from "../ui/PageHeader";
import {
  DEFAULT_SETTINGS_PANE,
  SETTINGS_GROUPS,
  findSettingsPane
} from "./settingsPanes";

export function SettingsPage() {
  const [paneId, setPaneId] = useState(DEFAULT_SETTINGS_PANE);
  const scrollRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  const pane = findSettingsPane(paneId);
  const Pane = pane.component;

  // Each pane is its own page, so it starts at the top instead of inheriting
  // where the previous one happened to be scrolled to.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [paneId]);

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto px-6 py-7">
      {/* Two nested containers. The outer one decides index-beside-content vs.
          index-above-content; the inner one is what every pane's own two-up
          rows measure themselves against. Both are the *column*, never the
          window — settings shares the canvas with the thread. */}
      <div className="@container mx-auto max-w-4xl">
        <div className="grid gap-6 @[720px]:grid-cols-[184px_minmax(0,1fr)] @[720px]:gap-10">
          <SettingsNav active={paneId} onSelect={setPaneId} />

          <div className="@container min-w-0">
            <PageHeader
              icon={MonitorCog}
              eyebrow="Settings"
              title={pane.label}
              description={pane.description}
            />
            {/* Keyed by pane: the same barely-there fade the app uses between
                routes — one entrance layer, nothing stacked inside. */}
            <motion.div
              key={paneId}
              className="grid gap-4"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...settle, duration: 0.2 }}
            >
              <Pane />
            </motion.div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The index of settings pages. A sticky column when the page column is wide
 * enough for one; a horizontal strip of chips when it isn't, so every pane
 * stays reachable without hiding any behind a menu.
 */
function SettingsNav({
  active,
  onSelect
}: {
  active: string;
  onSelect: (id: string) => void;
}) {
  return (
    <nav aria-label="Settings" className="min-w-0 self-start @[720px]:sticky @[720px]:top-0">
      {/* Wide: grouped vertical list. */}
      <div className="hidden gap-5 @[720px]:grid">
        {SETTINGS_GROUPS.map((group) => (
          <div key={group.group} className="grid gap-1">
            <div className="px-2 pb-1 text-micro font-semibold uppercase text-subtle">
              {group.group}
            </div>
            {group.panes.map((entry) => {
              const Icon = entry.icon;
              const selected = active === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  aria-current={selected ? "page" : undefined}
                  onClick={() => onSelect(entry.id)}
                  className={cn(
                    "flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none",
                    "transition-colors duration-fast focus-visible:shadow-ring",
                    selected
                      ? "bg-primary-soft font-medium text-primary-soft-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 truncate">{entry.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {/* Narrow: one scrollable row, groups flattened. */}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 @[720px]:hidden">
        {SETTINGS_GROUPS.flatMap((group) => group.panes).map((entry) => {
          const Icon = entry.icon;
          const selected = active === entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              aria-current={selected ? "page" : undefined}
              onClick={() => onSelect(entry.id)}
              className={cn(
                "flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm outline-none",
                "transition-colors duration-fast focus-visible:shadow-ring",
                selected
                  ? "border-transparent bg-primary-soft font-medium text-primary-soft-foreground"
                  : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {entry.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
