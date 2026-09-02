import { PanelLeftClose, Eraser, SquarePen, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSingleColumn } from "../../hooks/useShellLayout";
import { PROVIDER_LABELS, resolveModel } from "../../services/ai/providers";
import { useSettingsStore } from "../../stores/settingsStore";
import {
  ASSISTANT_DEFAULT_WIDTH,
  ASSISTANT_MAX_WIDTH,
  ASSISTANT_MIN_WIDTH,
  useUiStore
} from "../../stores/uiStore";
import { cn } from "../../utils/cn";
import { IconButton } from "../ui/IconButton";
import { useAssistantStore } from "../../stores/assistantStore";
import { BriefingBanner } from "./BriefingBanner";
import { Composer } from "./Composer";
import { MessageList } from "./MessageList";
import { SessionHistoryMenu } from "./SessionHistoryMenu";
import { Tooltip } from "../ui/Tooltip";

/**
 * The **Thread** — the conversation, as a first-class column of the shell
 * (AppShell renders it as a peer of the Canvas, not as a rail bolted onto it).
 *
 * Two shapes, one component:
 *  - *docked* (two-column window): a fixed, user-resizable width, with the drag
 *    handle on its **right** edge — the edge it shares with the canvas.
 *  - *full* (single-column window): the whole content area. No handle and no
 *    collapse control, because the shell's Thread/Canvas switcher owns
 *    visibility there.
 *
 * It never floats and never covers the canvas in either shape.
 */
export function AssistantDock() {
  const singleColumn = useSingleColumn();
  const open = useUiStore((s) => s.assistantOpen);
  const close = useUiStore((s) => s.closeAssistant);
  const width = useUiStore((s) => s.assistantWidth);
  const setWidth = useUiStore((s) => s.setAssistantWidth);
  const confirm = useUiStore((s) => s.confirm);
  const clear = useAssistantStore((s) => s.clear);
  const newSession = useAssistantStore((s) => s.newSession);
  const hasMessages = useAssistantStore((s) => s.messages.length > 0);
  const status = useAssistantStore((s) => s.status);
  const settings = useSettingsStore((state) => state.settings);

  const name = settings.assistantName.trim() || "Assistant";
  const active = status === "thinking" || status === "streaming";
  const provider = PROVIDER_LABELS[settings.aiProvider];
  const model = resolveModel(settings);

  // In one column the thread is only mounted when it is the visible pane, so
  // the collapse state does not apply to it.
  const expanded = singleColumn || open;

  const [dragging, setDragging] = useState(false);
  const asideRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  // Clearing is irreversible and the button sits one slot away from Collapse —
  // a misclick must not destroy the conversation.
  const confirmClear = useCallback(() => {
    void (async () => {
      if (
        await confirm({
          title: "Clear conversation",
          message: "Clear this conversation? This can't be undone.",
          confirmLabel: "Clear",
          danger: true
        })
      ) {
        clear();
      }
    })();
  }, [clear, confirm]);

  // Keep the collapsed column out of the tab order / off the pointer, without
  // unmounting it (preserves chat scroll state + the width transition).
  useEffect(() => {
    contentRef.current?.toggleAttribute("inert", !expanded);
  }, [expanded]);

  // Drag the right edge to resize. The column is left-anchored (it sits between
  // the sidebar and the canvas), so the target width is the distance from its
  // own left edge to the cursor.
  const startResize = useCallback(
    (event: React.MouseEvent) => {
      event.preventDefault();
      const left = asideRef.current?.getBoundingClientRect().left ?? 0;
      setDragging(true);
      const onMove = (e: MouseEvent) => setWidth(e.clientX - left);
      const onUp = () => {
        setDragging(false);
        document.body.style.removeProperty("cursor");
        document.body.style.removeProperty("user-select");
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    },
    [setWidth]
  );

  return (
    <aside
      ref={asideRef}
      aria-label={name}
      aria-hidden={!expanded}
      style={singleColumn ? undefined : { width: open ? width : 0 }}
      className={cn(
        "relative z-10 flex flex-col overflow-hidden border-border bg-background",
        // max-w-[55%] is the Canvas column's guarantee. The stored width is
        // clamped only against [MIN, MAX], so a thread dragged to 640 in a
        // 1101px window (just above SINGLE_COLUMN_MAX) left the canvas 236px —
        // narrower than any page can render. The cap is a percentage of the
        // post-sidebar area, so it tracks window *and* sidebar changes with no
        // resize listener, and it never fights ASSISTANT_MIN_WIDTH: at the
        // narrowest two-column window 55% is still ~482px.
        singleColumn ? "min-h-0 w-full flex-1" : "h-full max-w-[55%] shrink-0 border-r",
        !expanded && "pointer-events-none border-r-0",
        !singleColumn &&
          !dragging &&
          "motion-safe:transition-[width] motion-safe:duration-normal"
      )}
    >
      {/* Resize handle — a wide invisible hit area over a thin accent rule.
          Keyboard-operable too: arrows nudge, Enter/double-click resets. */}
      {!singleColumn && open ? (
        <Tooltip content="Drag to resize · double-click to reset" side="right">
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize conversation"
            aria-valuemin={ASSISTANT_MIN_WIDTH}
            aria-valuemax={ASSISTANT_MAX_WIDTH}
            aria-valuenow={width}
            tabIndex={0}
            onMouseDown={startResize}
            onDoubleClick={() => setWidth(ASSISTANT_DEFAULT_WIDTH)}
            onKeyDown={(event) => {
              // The column is left-anchored: moving the handle right widens it.
              if (event.key === "ArrowRight") {
                event.preventDefault();
                setWidth(width + 24);
              } else if (event.key === "ArrowLeft") {
                event.preventDefault();
                setWidth(width - 24);
              } else if (event.key === "Enter") {
                event.preventDefault();
                setWidth(ASSISTANT_DEFAULT_WIDTH);
              }
            }}
            className="group absolute inset-y-0 right-0 z-20 w-1.5 cursor-col-resize outline-none"
          >
            <span
              aria-hidden="true"
              className={cn(
                "absolute inset-y-0 right-0 w-px transition-colors",
                dragging
                  ? "bg-primary"
                  : "bg-transparent group-hover:bg-primary/60 group-focus-visible:bg-primary"
              )}
            />
          </div>
        </Tooltip>
      ) : null}

      {/* Fixed-width content so it doesn't squish while the column animates. */}
      <div
        ref={contentRef}
        style={singleColumn ? undefined : { width }}
        className={cn("flex h-full min-h-0 flex-col", singleColumn && "w-full")}
      >
        {/* No drag strip of its own any more: the shell's Now bar is the one
            top band for every column, and it carries the drag region. A second
            44px strip here just pushed the conversation down. */}
        <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
          <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
            <span className="relative flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary-soft-foreground">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span
                aria-hidden="true"
                className={cn(
                  "absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-background",
                  active
                    ? "bg-primary motion-safe:animate-pulse"
                    : "bg-muted-foreground"
                )}
              />
            </span>
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="truncate">{name}</span>
              <span
                className="truncate text-[11px] font-normal text-muted-foreground"
                title={`${model} · ${provider}`}
              >
                {model} · {provider}
              </span>
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <IconButton
              icon={SquarePen}
              label="New chat"
              variant="ghost"
              size="sm"
              onClick={newSession}
              disabled={!hasMessages}
            />
            <SessionHistoryMenu />
            {hasMessages ? (
              <IconButton
                icon={Eraser}
                label="Clear conversation"
                variant="ghost"
                size="sm"
                onClick={confirmClear}
              />
            ) : null}
            {/* Collapse, not close: the agent has no "open" state any more, it
                just gives the canvas the whole width for a while. Cmd/Ctrl+J
                brings it back and puts the caret in the composer. */}
            {!singleColumn ? (
              <IconButton
                icon={PanelLeftClose}
                label="Collapse conversation"
                variant="ghost"
                size="sm"
                onClick={close}
              />
            ) : null}
          </div>
        </div>
        <BriefingBanner />
        <MessageList />
        <Composer />
      </div>
    </aside>
  );
}
