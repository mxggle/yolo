import { SendHorizonal, Square } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { COMPOSER_FOCUS_ATTR } from "../../hooks/useAssistantShortcut";
import { hasAiKey } from "../../services/ai/aiClient";
import { cn } from "../../utils/cn";
import { useSettingsStore } from "../../stores/settingsStore";
import { useUiStore } from "../../stores/uiStore";
import { Button } from "../ui/Button";
import { IconButton } from "../ui/IconButton";
import { AnimatePresence } from "framer-motion";
import { useAssistantStore } from "../../stores/assistantStore";
import { SlashCommandMenu, matchCommands, type SlashCommand } from "./SlashCommandMenu";
import { AutonomyMenu } from "./AutonomyMenu";

const MAX_HEIGHT = 220;

export function buildPlanPrompt(text: string): string {
  return `Organize the following into well-scoped tasks. Check for duplicates first and estimate from my history:\n\n${text}`;
}

const SLASH_PROMPTS: Record<string, (args: string) => string> = {
  plan: (args) => buildPlanPrompt(args),
  today: () => "How is today looking?",
  reschedule: () => "Reschedule what I didn't finish to tomorrow.",
  backlog: () => "Review my backlog and propose what to schedule this week."
};

type SlashState = { start: number; query: string } | null;

function activeSlashToken(value: string, caret: number): SlashState {
  const before = value.slice(0, caret);
  const lastSpace = before.lastIndexOf(" ");
  const tokenStart = lastSpace + 1;
  const token = before.slice(tokenStart);
  if (token.startsWith("/")) {
    return { start: tokenStart, query: token.slice(1) };
  }
  return null;
}

export function Composer() {
  const [value, setValue] = useState("");
  const [slash, setSlash] = useState<SlashState>(null);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const send = useAssistantStore((s) => s.send);
  const steer = useAssistantStore((s) => s.steer);
  const queuedSteer = useAssistantStore((s) => s.queuedSteer);
  const stop = useAssistantStore((s) => s.stop);
  const clear = useAssistantStore((s) => s.clear);
  const status = useAssistantStore((s) => s.status);
  const settings = useSettingsStore((s) => s.settings);
  const addToast = useUiStore((s) => s.addToast);
  const requestRoute = useUiStore((s) => s.requestRoute);
  const keyConfigured = hasAiKey(settings);

  const busy = status === "thinking" || status === "streaming";

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [value]);

  function submit() {
    const text = value.trim();
    if (text.length === 0 || !keyConfigured) return;

    // Mid-run steering (W8): the composer stays live while a turn runs, and
    // Enter queues instead of being swallowed. The loop folds the text in at
    // its next step boundary, so the run redirects without losing the work it
    // already did. Slash scaffolding is deliberately not applied here — a steer
    // is a note to the running turn, not a new command.
    if (busy) {
      steer(text);
      setValue("");
      setSlash(null);
      return;
    }

    // `display` is what the user sees in the chat; `outgoing` is what the model receives.
    // `/plan` wrapping is internal scaffolding, so it must not leak into the bubble.
    let display = text;
    let outgoing = text;
    if (text.startsWith("/")) {
      const [name, ...rest] = text.slice(1).split(/\s+/);
      const args = rest.join(" ").trim();
      const builder = SLASH_PROMPTS[name ?? ""];
      if (name === "clear") {
        clear();
        addToast({ kind: "info", title: "Conversation cleared" });
        setValue("");
        setSlash(null);
        return;
      }
      if (builder) {
        if (name === "plan") {
          display = args || text;
          outgoing = buildPlanPrompt(args);
        } else {
          display = builder(args);
          outgoing = display;
        }
      }
    }

    setValue("");
    setSlash(null);
    void send(display, outgoing === display ? undefined : outgoing);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submit();
  }

  // Only a menu with something in it gets to own Enter. A token like "/xyz"
  // matches nothing, so the menu ignores the key — and the composer used to
  // swallow it anyway, leaving a message that simply could not be sent.
  const slashMatches = slash === null ? [] : matchCommands(slash.query);
  const slashMenuOpen = slash !== null && slashMatches.length > 0;

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (slashMenuOpen) return; // the menu inserts the highlighted command
      submit();
    }
  }

  function handleChange(event: React.ChangeEvent<HTMLTextAreaElement>) {
    const next = event.target.value;
    const caret = event.target.selectionStart ?? next.length;
    const token = activeSlashToken(next, caret);
    setSlash(token);
    if (token) {
      setAnchorRect(event.target.getBoundingClientRect());
    }
    setValue(next);
  }

  function handleSlashSelect(command: SlashCommand) {
    if (command.immediate) {
      clear();
      addToast({ kind: "info", title: "Conversation cleared" });
      setValue("");
      setSlash(null);
      return;
    }
    const el = textareaRef.current;
    const caret = el?.selectionStart ?? value.length;
    const token = activeSlashToken(value, caret);
    const start = token?.start ?? caret;
    const inserted = `/${command.name} `;
    const next = value.slice(0, start) + inserted + value.slice(caret);
    setValue(next);
    setSlash(null);
    requestAnimationFrame(() => {
      const node = textareaRef.current;
      if (!node) return;
      const pos = start + inserted.length;
      node.focus();
      node.setSelectionRange(pos, pos);
    });
  }

  const placeholder = busy
    ? "Add a steer — it lands at the next step…"
    : keyConfigured
      ? "Describe what you want to plan…"
      : "Add an API key in Settings → AI";

  return (
    <form onSubmit={handleSubmit} className="shrink-0 border-t border-border p-3">
      {/* A queued steer has to be visible or it is indistinguishable from one
          that was swallowed. Static by design — no entrance animation. */}
      {busy && queuedSteer ? (
        <p data-queued-steer className="mb-1.5 truncate pl-1 text-[11px] text-muted-foreground">
          Queued for the next step: {queuedSteer}
        </p>
      ) : null}
      <div
        className={cn(
          "relative flex items-end gap-2 rounded-lg border border-border bg-surface px-2.5 py-2 shadow-xs",
          "transition-colors duration-fast focus-within:border-ring",
          !keyConfigured && "bg-muted/60"
        )}
      >
        <textarea
          ref={textareaRef}
          {...{ [COMPOSER_FOCUS_ATTR]: "" }}
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          rows={1}
          placeholder={placeholder}
          disabled={!keyConfigured}
          className="max-h-[220px] min-h-[2.25rem] flex-1 resize-none bg-transparent py-1 text-sm leading-relaxed text-foreground outline-none placeholder:text-subtle disabled:cursor-not-allowed"
        />
        {busy ? (
          <>
            {value.trim().length > 0 ? (
              <IconButton
                type="submit"
                icon={SendHorizonal}
                label="Queue this for the running turn"
                variant="secondary"
                size="sm"
              />
            ) : null}
            <IconButton
              icon={Square}
              label="Stop"
              variant="ghost"
              size="sm"
              onClick={() => stop()}
              className="bg-destructive-soft text-destructive hover:brightness-[1.02]"
            />
          </>
        ) : (
          <IconButton
            type="submit"
            icon={SendHorizonal}
            label="Send"
            variant="secondary"
            size="sm"
            disabled={!keyConfigured || value.trim().length === 0}
          />
        )}

        <AnimatePresence>
          {slashMenuOpen && slash ? (
            <SlashCommandMenu
              query={slash.query}
              anchorRect={anchorRect}
              onSelect={handleSlashSelect}
              onClose={() => setSlash(null)}
            />
          ) : null}
        </AnimatePresence>
      </div>

      {keyConfigured ? (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 pl-1">
          <AutonomyMenu />
          <p className="text-[11px] tabular-nums text-muted-foreground">
            {busy ? (
              <>
                <kbd className="rounded-sm border border-border bg-muted px-1 font-sans">↵</kbd> to steer this
                turn
              </>
            ) : (
              <>
                <kbd className="rounded-sm border border-border bg-muted px-1 font-sans">↵</kbd> to send ·{" "}
                <kbd className="rounded-sm border border-border bg-muted px-1 font-sans">Shift+↵</kbd> for a new
                line
              </>
            )}
            {value.length > 0 ? ` · ${value.length}` : ""}
          </p>
        </div>
      ) : (
        // Without a key the box is inert, so say where the switch is instead of
        // leaving a dead textarea and a greyed-out send button.
        <div className="mt-1.5 flex items-center justify-between gap-2 pl-1">
          <p className="text-[11px] text-muted-foreground">
            No provider key yet.
          </p>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => requestRoute("settings")}
          >
            Open AI settings
          </Button>
        </div>
      )}
    </form>
  );
}
