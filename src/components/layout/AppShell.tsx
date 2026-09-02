import { motion, useReducedMotion } from "framer-motion";
import {
  PanelLeftClose,
  PanelLeftOpen,
  type LucideIcon
} from "lucide-react";
import logoSrc from "../../assets/logo.png";
import { type ReactNode } from "react";
import { useSingleColumn } from "../../hooks/useShellLayout";
import { AgentBar } from "./AgentBar";
import { NowBar } from "./NowBar";
import { useUiStore } from "../../stores/uiStore";
import { cn } from "../../utils/cn";
import { settle } from "../../utils/motion";
import { isMac } from "../../utils/platform";
import { Tooltip } from "../ui/Tooltip";

type Route<T extends string> = {
  id: T;
  label: string;
  icon: LucideIcon;
  /** "footer" pins the route to a meta section at the bottom of the sidebar
   *  (Settings/About), keeping the day-to-day destinations up top. */
  group?: "footer";
  /**
   * Sub-destinations this one nav item stands for.
   *
   * The sidebar names the product's three beats — *plan the day, run one focus,
   * review the truth* — rather than listing every page, so a newcomer reads a
   * rhythm instead of a file drawer. The item is selected when **any** member
   * is, and a tab strip appears above the canvas to move between them.
   *
   * Deliberately not new route ids: `members[].id` are the existing routes, so
   * every deep link still lands (the tray's "My Day", the debrief toast, the
   * assistant's "Open AI settings") and simply lights up the beat it belongs to.
   * `id` must appear among the members — it is the beat's landing page.
   */
  members?: { id: T; label: string }[];
};

type AppShellProps<T extends string> = {
  routes: Route<T>[];
  activeRoute: T;
  onRouteChange: (route: T) => void;
  title: string;
  /** The **Canvas**: the current page. A first-class column, never covered. */
  children: ReactNode;
  /** The **Thread**: the conversation. A first-class column too — a peer of the
   *  canvas, not a rail bolted onto it. Rendered first (left of the canvas)
   *  because the conversation is the app's main surface, and the canvas is what
   *  follows along beside it. */
  thread?: ReactNode;
  /** Extra controls for the canvas's top strip — used for the steering marker. */
  canvasHeader?: ReactNode;
};

export function AppShell<T extends string>({
  routes,
  activeRoute,
  onRouteChange,
  title,
  children,
  thread,
  canvasHeader
}: AppShellProps<T>) {
  const sidebarCollapsed = useUiStore((state) => state.sidebarCollapsed);
  const toggleSidebar = useUiStore((state) => state.toggleSidebar);
  const shellPane = useUiStore((state) => state.shellPane);
  const setShellPane = useUiStore((state) => state.setShellPane);
  const noteManualCanvasChange = useUiStore((state) => state.noteManualCanvasChange);
  const reduceMotion = useReducedMotion();
  const singleColumn = useSingleColumn();

  // Picking a route is a hand-driven canvas move: it opens the 60s window in
  // which the agent will not steer, and in single-column mode it brings the
  // canvas forward (you asked for a page, you get the page).
  const selectRoute = (route: T) => {
    noteManualCanvasChange();
    setShellPane("canvas");
    onRouteChange(route);
  };

  const selectPane = (pane: "thread" | "canvas") => {
    noteManualCanvasChange();
    setShellPane(pane);
  };

  // ── Brand (shared) ──────────────────────────────────────────────────────
  // One line, on the same left inset as the nav rows below it. macOS sidebars
  // identify the app with a mark and a name; the tagline that used to sit here
  // is marketing copy, and a two-line header made the panel top-heavy.
  const brand = (
    <div
      className={cn(
        "flex shrink-0 items-center px-2 pb-2",
        // 10px gap: puts the wordmark on the exact x of the nav labels below
        // (22px mark + 10 == 16px glyph + 8px row gap + 8px row padding).
        sidebarCollapsed ? "justify-center" : "gap-[10px]"
      )}
    >
      <img
        src={logoSrc}
        alt=""
        aria-hidden="true"
        className="h-[22px] w-[22px] shrink-0 rounded-[6px] object-contain"
      />
      {!sidebarCollapsed && (
        <span className="truncate text-[13px] font-semibold tracking-[-0.01em] text-foreground">
          {title}
        </span>
      )}
    </div>
  );

  // ── Nav (shared) ────────────────────────────────────────────────────────
  const memberIds = (route: Route<T>): T[] =>
    route.members?.map((member) => member.id) ?? [route.id];

  const renderRoute = (route: Route<T>) => {
    const Icon = route.icon;
    const active = memberIds(route).includes(activeRoute);
    const button = (
      <button
        type="button"
        onClick={() => selectRoute(route.id)}
        aria-label={route.label}
        aria-current={active ? "page" : undefined}
        className={cn(
          // 28pt rows on a 6-8pt radius: AppKit source-list metrics. Collapsed,
          // the row becomes a square so the pill hugs the icon instead of
          // stretching the full width of the rail.
          "group relative flex w-full items-center rounded-md text-[13px] font-medium",
          "transition-colors duration-fast",
          sidebarCollapsed
            ? "mx-auto h-8 w-8 justify-center px-0"
            : "h-7 gap-2 px-2",
          // Hover wash only on unselected rows — the selection pill already
          // owns the highlight, and washing it again reads as a double state.
          !active && "sidebar-row",
          active ? "text-primary-soft-foreground" : "text-foreground/85"
        )}
      >
        {/* Shared-layout pill: one element glides between routes instead of
            each button toggling its own background. Icon/label are `relative`
            so they paint above it without extra z-index. */}
        {active && (
          <motion.span
            layoutId="nav-active-pill"
            className="absolute inset-0 rounded-md bg-primary-soft"
            // settle, shortened: the pill glides and stops dead — no bounce,
            // matching the app's no-overshoot arrival language.
            transition={
              reduceMotion ? { duration: 0 } : { ...settle, duration: 0.25 }
            }
            aria-hidden="true"
          />
        )}
        <Icon
          className={cn(
            "relative h-4 w-4 shrink-0",
            // Unselected glyphs sit a step back from their label, the way
            // AppKit renders secondary-tinted symbols in a source list.
            !active && "text-muted-foreground group-hover:text-foreground/90"
          )}
          aria-hidden="true"
        />
        {!sidebarCollapsed && (
          <span className="relative truncate">{route.label}</span>
        )}
      </button>
    );

    return sidebarCollapsed ? (
      <Tooltip key={route.id} content={route.label} side="right">
        {button}
      </Tooltip>
    ) : (
      <div key={route.id}>{button}</div>
    );
  };

  const primaryRoutes = routes.filter((route) => route.group !== "footer");
  const footerRoutes = routes.filter((route) => route.group === "footer");

  // ── Beat sub-tabs ───────────────────────────────────────────────────────
  // Shown only for a beat that holds more than one page. Deliberately without
  // a gliding pill: the route change already animates the page container, and
  // a second moving layer on the same state change is exactly the stacked
  // motion this app's language rules out.
  const activeBeat = primaryRoutes.find((route) =>
    memberIds(route).includes(activeRoute)
  );
  const beatTabs =
    activeBeat && activeBeat.members && activeBeat.members.length > 1 ? (
      <div
        role="tablist"
        aria-label={`${activeBeat.label} sections`}
        className="flex shrink-0 items-center gap-1 px-4 pt-3"
      >
        {activeBeat.members.map((member) => {
          const selected = member.id === activeRoute;
          return (
            <button
              key={member.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => selectRoute(member.id)}
              className={cn(
                "rounded-md px-2.5 py-1 text-[13px] font-medium",
                "transition-colors duration-fast",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40",
                selected
                  ? "bg-primary-soft text-primary-soft-foreground"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              )}
            >
              {member.label}
            </button>
          );
        })}
      </div>
    ) : null;
  const activeLabel = routes.find((route) => route.id === activeRoute)?.label ?? "Canvas";

  const nav = (
    <nav className="flex-1 space-y-px overflow-y-auto px-2 pb-2 pt-0.5">
      {primaryRoutes.map(renderRoute)}
    </nav>
  );

  // Inset hairline divider (not full-bleed) so it doesn't collide with the
  // floating card's rounded corners.
  const footerNav = footerRoutes.length ? (
    <div className="shrink-0 px-2 pb-2">
      <div className="mb-2 h-px bg-border/60" aria-hidden="true" />
      <nav className="space-y-px">{footerRoutes.map(renderRoute)}</nav>
    </div>
  ) : null;

  // Shared styling for the floating-sidebar collapse/expand toggle so both
  // states render an identical control (only the icon + position differ).
  const toggleButtonClass =
    "sidebar-row inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors duration-fast hover:text-foreground";

  const stripHeight = isMac ? "h-11" : "h-9";

  // ── Thread / Canvas switcher (single column only) ────────────────────────
  const paneSwitcher = (
    <div
      role="tablist"
      aria-label="Workspace"
      // `shrink-0`: this is the only way back to the other pane in single
      // column, and its tabs have no room to squash — the Now bar's identity
      // block is what absorbs a narrow window (see `NowIdentity`).
      className="relative z-10 flex shrink-0 items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5 shadow-xs"
    >
      {(
        [
          { id: "thread" as const, label: "Conversation" },
          { id: "canvas" as const, label: activeLabel }
        ]
      ).map((pane) => {
        const active = shellPane === pane.id;
        return (
          <button
            key={pane.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => selectPane(pane.id)}
            className={cn(
              "relative rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors duration-fast",
              active ? "text-primary-soft-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {active && (
              <motion.span
                layoutId="shell-pane-pill"
                className="absolute inset-0 rounded-[6px] bg-primary-soft"
                transition={reduceMotion ? { duration: 0 } : { ...settle, duration: 0.25 }}
                aria-hidden="true"
              />
            )}
            <span className="relative truncate">{pane.label}</span>
          </button>
        );
      })}
    </div>
  );

  // ── Shell ────────────────────────────────────────────────────────────────
  // Two first-class columns — Thread, then Canvas — beside a flush, full-height
  // sidebar. Nothing ever floats over the page: a window too narrow for both
  // columns shows one at a time instead. The only platform-conditional bits are
  // the ones native chrome forces — every column's top strip has to be tall
  // enough to clear macOS's traffic lights, and the collapsed sidebar has to be
  // wide enough for them (see `position_traffic_lights` in src-tauri/src/lib.rs,
  // which insets them into that strip).
  return (
    <div className="app-canvas relative flex h-screen overflow-hidden text-foreground">
      <aside
        className={cn(
          "sidebar-material flex shrink-0 flex-col overflow-hidden border-r border-border/70",
          "motion-safe:transition-[width] motion-safe:duration-normal",
          // 92px collapsed on macOS: the traffic lights end at ~71pt, so this
          // leaves the same ~20pt of air on their right as the 19pt inset gives
          // them on the left. At 84 the zoom button sat almost on the hairline.
          sidebarCollapsed ? (isMac ? "w-[92px]" : "w-[60px]") : "w-[224px]"
        )}
      >
        {/* Header: a drag region, and on macOS the strip the traffic lights
            sit in. px-2 puts the collapse toggle on the same right edge as the
            nav rows below it. */}
        <div
          className={cn(
            "relative flex shrink-0 items-center justify-end px-2",
            stripHeight
          )}
        >
          <div
            data-tauri-drag-region
            className="absolute inset-0"
            aria-hidden="true"
          />
          {!sidebarCollapsed && (
            <Tooltip content="Collapse sidebar" side="bottom">
              <button
                type="button"
                aria-label="Collapse sidebar"
                aria-expanded
                onClick={toggleSidebar}
                className={cn(toggleButtonClass, "relative z-10")}
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </Tooltip>
          )}
        </div>

        {/* Collapsed, the expand toggle drops below the header — on macOS that
            is the only place it can go without landing on a traffic light. */}
        {sidebarCollapsed && (
          <div className="flex shrink-0 justify-center pb-1">
            <Tooltip content="Expand sidebar" side="right">
              <button
                type="button"
                aria-label="Expand sidebar"
                aria-expanded={false}
                onClick={toggleSidebar}
                className={toggleButtonClass}
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            </Tooltip>
          </div>
        )}

        {brand}
        {nav}
        {footerNav}
      </aside>

      {/* Both columns sit above one shell-level strip: the Now bar. The running
          timer is the product's heartbeat, so it belongs to the shell rather
          than to any one page (W4) — it stays put through every route change
          and through both shell modes. */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* One top band for the whole shell: the Now bar carries the window
            drag region and the shell's strip controls. Stacking it above a
            separate 44px strip cost the app a second row of chrome and left
            the top edge undraggable. */}
        <NowBar
          leading={singleColumn && thread ? paneSwitcher : null}
          trailing={canvasHeader}
        />
        <div className="flex min-h-0 flex-1">
      {singleColumn ? (
        // ── One column: the switcher decides which of the two peers is up ──
        <div className="flex min-w-0 flex-1 flex-col">
          {shellPane === "thread" && thread ? (
            <div className="flex min-h-0 min-w-0 flex-1 flex-col">{thread}</div>
          ) : (
            <>
              {beatTabs}
              <main className="min-w-0 flex-1 overflow-hidden">{children}</main>
              <AgentBar />
            </>
          )}
        </div>
      ) : (
        <>
          {/* ── Thread column ──────────────────────────────────────────── */}
          {thread}

          {/* ── Canvas column ──────────────────────────────────────────── */}
          <div className="flex min-w-0 flex-1 flex-col">
            {beatTabs}
            {/* `overflow-hidden`, not `auto`: every page owns its own scroll
                container (`h-full overflow-y-auto`, or Today's internal panes),
                so this column never needs to scroll — and must not be able to.
                Our scrollbars are custom-width (styles.css) and so take layout
                space, and the route transition's `translateY(4px)` counts as
                scrollable overflow: an `auto` main grows a 10px scrollbar for
                the length of every page transition, then snaps the centered
                content sideways when it goes away. */}
            <main className="min-w-0 flex-1 overflow-hidden">{children}</main>
            <AgentBar />
          </div>
        </>
      )}
        </div>
      </div>
    </div>
  );
}
