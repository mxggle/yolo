import { Settings, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { hasAiKey } from "../../services/ai/aiClient";
import { useSettingsStore } from "../../stores/settingsStore";
import { useUiStore } from "../../stores/uiStore";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Skeleton";
import { useAssistantStore } from "../../stores/assistantStore";
import { AssistantEmptyState } from "./EmptyState";
import { MessageRow } from "./MessageRow";
import { ReasoningPanel } from "./ReasoningPanel";
import { ScrollToBottomButton } from "./ScrollToBottomButton";
import { ThreadSystemBlock } from "./ThreadSystemBlock";
import { useThreadItems } from "./useThreadItems";

const SCROLL_THRESHOLD = 120;

/**
 * The thread — the conversation **and** the day (W5).
 *
 * Messages and the day's recorded facts (task lifecycle events, breaks, the
 * day's opening shape, its debrief) are merged by timestamp in
 * `threadItems.ts`; this component only renders the two rhythms: messages with
 * air around them, runs of system lines packed tight beneath.
 *
 * With no API key configured the conversation half is empty and the system half
 * is not — which is the point: the thread is still a complete day timeline.
 */
export function MessageList() {
  const messages = useAssistantStore((s) => s.messages);
  const status = useAssistantStore((s) => s.status);
  const steps = useAssistantStore((s) => s.steps);
  const error = useAssistantStore((s) => s.error);
  const streamingMessageId = useAssistantStore((s) => s.streamingMessageId);
  const send = useAssistantStore((s) => s.send);
  const settings = useSettingsStore((s) => s.settings);
  const requestRoute = useUiStore((s) => s.requestRoute);
  const keyConfigured = hasAiKey(settings);
  const assistantName = settings.assistantName.trim() || "Assistant";

  const groups = useThreadItems();

  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const prevCount = useRef(0);
  const [showScrollButton, setShowScrollButton] = useState(false);

  function nearBottom(): boolean {
    const el = scrollRef.current;
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight < SCROLL_THRESHOLD;
  }

  function handleScroll() {
    setShowScrollButton(!nearBottom());
  }

  function scrollToBottom() {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }

  // When a new message is appended (the user sends, or the assistant turn begins) always
  // pin to the bottom — the user initiated it. For in-place streaming token updates, only
  // follow along if the user is already near the bottom, so reading earlier text isn't yanked.
  useEffect(() => {
    const appended = groups.length > prevCount.current;
    prevCount.current = groups.length;
    if (appended || nearBottom()) {
      bottomRef.current?.scrollIntoView({ behavior: appended ? "auto" : "smooth" });
    }
  }, [groups, status, streamingMessageId]);

  function openSettings() {
    // The dock is non-modal now, so it can stay open while settings render in
    // the reflowed main area — the user sees their key land without losing chat.
    requestRoute("settings");
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {/* Deliberately NOT aria-live: streaming token updates would make screen
          readers re-announce the growing reply on every render. */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="h-full overflow-y-auto p-4"
      >
        {groups.length === 0 ? (
          keyConfigured ? (
            <AssistantEmptyState name={assistantName} onPick={(text) => void send(text)} />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
              <p className="text-sm font-medium text-foreground">Connect an API key to begin</p>
              <p className="text-xs text-muted-foreground">
                {assistantName} runs on your own provider key. Add one to start planning your day.
              </p>
              <Button size="sm" variant="secondary" onClick={openSettings}>
                <Settings className="h-3.5 w-3.5" aria-hidden="true" /> Open AI settings
              </Button>
            </div>
          )
        ) : (
          <div className="space-y-6">
            {!keyConfigured ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface-2 px-3 py-2">
                <p className="min-w-0 text-xs text-muted-foreground">
                  Connect an API key to talk to {assistantName}.
                </p>
                <Button size="sm" variant="ghost" onClick={openSettings}>
                  <Settings className="h-3.5 w-3.5" aria-hidden="true" /> Settings
                </Button>
              </div>
            ) : null}
            {groups.map((group) =>
              group.kind === "message" ? (
                <MessageRow
                  key={group.id}
                  message={group.item.message}
                  isStreaming={group.item.message.id === streamingMessageId}
                />
              ) : (
                <ThreadSystemBlock key={group.id} items={group.items} />
              )
            )}
            {status === "thinking" ? (
              <div className="flex gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-3">
                  <ReasoningPanel steps={steps} active={true} />
                  <div className="space-y-1.5">
                    <Skeleton className="h-3 w-3/4 rounded-full" />
                    <Skeleton className="h-3 w-1/2 rounded-full" />
                    <Skeleton className="h-3 w-1/3 rounded-full" />
                  </div>
                </div>
              </div>
            ) : null}
            {status === "streaming" && steps.length > 0 ? (
              <div className="pl-[1.875rem]">
                <ReasoningPanel steps={steps} active={false} />
              </div>
            ) : null}
            {status === "error" && error ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground"
              >
                {/* Provider errors carry urls and raw payloads; wrap them
                    instead of widening the thread column. */}
                <span className="min-w-0 break-words">{error}</span>
              </div>
            ) : null}
            <div ref={bottomRef} />
          </div>
        )}
      </div>
      <ScrollToBottomButton visible={showScrollButton} onClick={scrollToBottom} />
    </div>
  );
}
