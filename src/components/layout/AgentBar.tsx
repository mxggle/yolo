import { Sparkles } from "lucide-react";
import { useSettingsStore } from "../../stores/settingsStore";
import { useUiStore } from "../../stores/uiStore";
import { focusConversation } from "../../hooks/useAssistantShortcut";
import { cn } from "../../utils/cn";
import { isMac } from "../../utils/platform";

const SHORTCUT = `${isMac ? "⌘" : "Ctrl+"}J`;

/**
 * The agent's permanent reach, on ~44px.
 *
 * Yolo's rhythm is *plan the day, run one focus, review the truth*, and the
 * middle beat is most of the day. A docked conversation column charged the
 * task list a third of its width for a surface used a handful of times — so
 * the Thread collapses by default (see `readAssistantOpen`) and this row takes
 * its place at the foot of the canvas.
 *
 * The distinction it draws is the point: the agent's **availability** is
 * permanent, its **surface** is not. There is no launcher to hunt for and no
 * "open the assistant" ceremony — an input is simply always there, and using it
 * expands the conversation. It is deliberately a button rather than a live
 * textarea: one composer owns the draft, so there is no second input to keep in
 * sync and no half-typed text stranded in the wrong place.
 *
 * It stays useful with no model configured — the Thread also carries the day's
 * own record (started / paused / completed), so this is the way into the
 * timeline as much as into the conversation.
 */
export function AgentBar() {
  const open = useUiStore((state) => state.assistantOpen);
  const assistantName = useSettingsStore((state) => state.settings.assistantName);

  // While the conversation is expanded it owns its own composer; a second
  // invitation to the same place would just be noise.
  if (open) return null;

  const name = assistantName.trim() || "your assistant";

  return (
    <div className="shrink-0 border-t border-border/70 px-3 py-2">
      <button
        type="button"
        onClick={focusConversation}
        aria-label={`Talk to ${name}`}
        aria-keyshortcuts="Meta+J Control+J"
        className={cn(
          "group flex h-9 w-full items-center gap-2.5 rounded-lg border border-border bg-surface-2 px-3",
          "text-left text-sm text-muted-foreground",
          "transition-colors duration-fast hover:border-border-strong hover:text-foreground",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        )}
      >
        <Sparkles
          className="h-4 w-4 shrink-0 text-primary/70 transition-colors duration-fast group-hover:text-primary"
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1 truncate">
          Ask about today, or say what to change
        </span>
        <kbd
          className="shrink-0 rounded border border-border bg-surface px-1.5 py-0.5 font-mono text-[11px] text-subtle"
          aria-hidden="true"
        >
          {SHORTCUT}
        </kbd>
      </button>
    </div>
  );
}
