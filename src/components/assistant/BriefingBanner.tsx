import { CalendarClock } from "lucide-react";
import { hasAiKey } from "../../services/ai/aiClient";
import { summarizeBriefing, type BriefingTone } from "../../services/ai/assistant/briefingSummary";
import { useAssistantStore } from "../../stores/assistantStore";
import { useSettingsStore } from "../../stores/settingsStore";
import { cn } from "../../utils/cn";
import { Button } from "../ui/Button";
import { useDayBriefing } from "./useDayBriefing";

/**
 * Tone tints the *icon*, not the panel.
 *
 * A full-bleed amber bar across the top of the dock read as an error the user
 * had to deal with before anything else — for a line whose whole job is to
 * describe the shape of the day. Semantic color still carries the reading; it
 * just does it at the size of a glyph instead of a banner.
 */
const TONE_ICON: Record<BriefingTone, string> = {
  info: "text-primary",
  warn: "text-warning",
  good: "text-success"
};

/** Headlines are written as "verdict — detail"; the verdict is the part worth
 *  setting in ink, and the detail is the supporting number. */
function splitHeadline(headline: string): [string, string | null] {
  const index = headline.indexOf(" — ");
  if (index === -1) return [headline, null];
  return [headline.slice(0, index), headline.slice(index + 3)];
}

/** A compact, deterministic "today at a glance" panel with one contextual
 *  action. Rendering needs no API call; the CTA only sends a prompt when a key
 *  is set. */
export function BriefingBanner() {
  const briefing = useDayBriefing();
  const send = useAssistantStore((state) => state.send);
  const thinking = useAssistantStore((state) => state.status === "thinking");
  const settings = useSettingsStore((state) => state.settings);
  const keyConfigured = hasAiKey(settings);

  const summary = summarizeBriefing(briefing);
  const [verdict, detail] = splitHeadline(summary.headline);
  const showCta = Boolean(summary.cta) && keyConfigured;

  return (
    <div className="shrink-0 px-3 pt-3">
      <div className="rounded-lg border border-border bg-surface-2 px-3 py-2.5">
        <div className="flex items-start gap-2">
          <CalendarClock
            className={cn("mt-px h-3.5 w-3.5 shrink-0", TONE_ICON[summary.tone])}
            aria-hidden="true"
          />
          <p className="min-w-0 flex-1 text-xs leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">{verdict}</span>
            {detail ? <> — {detail}</> : null}
          </p>
        </div>
        {showCta ? (
          <div className="mt-2 flex justify-end">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={thinking}
              onClick={() => void send(summary.cta!.prompt)}
            >
              {summary.cta!.label}
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
