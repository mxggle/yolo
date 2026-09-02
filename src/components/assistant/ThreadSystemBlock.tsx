import { format } from "date-fns";
import {
  Check,
  ChevronDown,
  CircleX,
  Coffee,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  type LucideIcon
} from "lucide-react";
import { useState } from "react";
import type { ThreadItem } from "../../services/ai/assistant/threadItems";
import type { TaskTimelineEventType } from "../../types";
import { cn } from "../../utils/cn";
import { formatDurationCompact } from "../../utils/duration";
import { Markdown } from "../ui/Markdown";
import { parseDateKey } from "../../utils/date";

/**
 * The day, rendered inside the conversation (W5).
 *
 * Every system fact is **one quiet line**: a time, a glyph, a phrase. They have
 * to be present and scannable — scrolling back through them is how you see how
 * the day actually went — without ever competing with the conversation. Hence
 * micro type, muted color, no cards, no color fills, and deliberately **no
 * entrance animation**: these arrive in bursts of five, and five stacked
 * entrances is noise, not feedback.
 *
 * The left inset matches `MessageRow`'s avatar column so the lines hang under
 * the conversation rather than beside it.
 */
export function ThreadSystemBlock({ items }: { items: ThreadItem[] }) {
  return (
    <div className="flex flex-col gap-1">
      {items.map((item) => (
        <ThreadSystemLine key={item.id} item={item} />
      ))}
    </div>
  );
}

function ThreadSystemLine({ item }: { item: ThreadItem }) {
  if (item.kind === "briefing") return <BriefingLine item={item} />;
  if (item.kind === "debrief") return <DebriefLine item={item} />;
  if (item.kind === "rest") return <RestLine item={item} />;
  if (item.kind === "event") return <EventLine item={item} />;
  return null; // messages are rendered by MessageRow
}

const EVENT_LABEL: Record<TaskTimelineEventType, { label: string; Icon: LucideIcon }> = {
  started: { label: "Started", Icon: Play },
  paused: { label: "Paused", Icon: Pause },
  resumed: { label: "Resumed", Icon: RotateCcw },
  completed: { label: "Finished", Icon: Check },
  dropped: { label: "Dropped", Icon: CircleX }
};

/** The shared shape of a system line: time gutter, glyph, phrase. */
function Line({
  at,
  Icon,
  children
}: {
  at: string;
  Icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline gap-2 pl-[1.875rem] text-micro text-muted-foreground">
      <span className="w-8 shrink-0 tabular-nums">{formatClock(at)}</span>
      <Icon className="h-3 w-3 shrink-0 translate-y-0.5" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </div>
  );
}

function EventLine({ item }: { item: Extract<ThreadItem, { kind: "event" }> }) {
  const { label, Icon } = EVENT_LABEL[item.event.event_type];
  return (
    <Line at={item.at} Icon={Icon}>
      <span className="font-medium text-foreground/70">{label}</span>{" "}
      <span>{item.event.task_title}</span>
    </Line>
  );
}

function RestLine({ item }: { item: Extract<ThreadItem, { kind: "rest" }> }) {
  return (
    <Line at={item.at} Icon={Coffee}>
      {item.endAt === null ? (
        <span className="font-medium text-foreground/70">Break</span>
      ) : (
        <>
          <span className="font-medium text-foreground/70">Break</span>{" "}
          <span>{formatDurationCompact(item.seconds ?? 0)}</span>
        </>
      )}
    </Line>
  );
}

/**
 * The day's opening line — a divider carrying the shape of the day. It is not
 * the sticky briefing panel repeated: that one is a live verdict with an
 * action, this one marks where a day begins in the scrollback.
 */
function BriefingLine({ item }: { item: Extract<ThreadItem, { kind: "briefing" }> }) {
  const { briefing } = item;
  const parts = [format(parseDateKey(item.date), "EEE, MMM d")];
  parts.push(briefing.openCount === 1 ? "1 task open" : `${briefing.openCount} tasks open`);
  if (briefing.scheduledMinutes > 0) {
    parts.push(`${formatDurationCompact(briefing.scheduledMinutes * 60)} planned`);
  }

  return (
    <div className="flex items-center gap-2 py-1">
      <span className="h-px flex-1 bg-border" aria-hidden="true" />
      <span className="shrink-0 text-micro font-medium text-muted-foreground">
        {parts.join(" · ")}
      </span>
      <span className="h-px flex-1 bg-border" aria-hidden="true" />
    </div>
  );
}

/**
 * The debrief is the one system item worth reading in full, so it is a line
 * that opens — closed by default, so the day still scans as lines.
 */
function DebriefLine({ item }: { item: Extract<ThreadItem, { kind: "debrief" }> }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex items-baseline gap-2 pl-[1.875rem] text-left text-micro text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground"
      >
        <span className="w-8 shrink-0 tabular-nums">{formatClock(item.at)}</span>
        <Sparkles className="h-3 w-3 shrink-0 translate-y-0.5" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium text-foreground/70">Debrief</span> for the day
        </span>
        <ChevronDown
          className={cn("h-3 w-3 shrink-0 transition-transform duration-fast", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      {open ? (
        <div className="ml-[1.875rem] rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs">
          <Markdown content={item.content} />
        </div>
      ) : null}
    </div>
  );
}

function formatClock(at: string): string {
  const parsed = new Date(at);
  return Number.isNaN(parsed.getTime()) ? "" : format(parsed, "HH:mm");
}
