import { KeyRound, Lock, Plug, Terminal } from "lucide-react";
import { PROVIDERS } from "../lib/agent";
import { Section, SectionHead } from "./ui/Section";
import { Reveal } from "./ui/Reveal";
import { CodeBlock } from "./agent/Code";

const CONFIG = [
  "{",
  "  \"mcpServers\": {",
  "    \"yolo\": {",
  "      \"command\": \"node\",",
  "      \"args\": [\"/path/to/yolo/mcp/dist/index.js\"]",
  "    }",
  "  }",
  "}"
];

const ASKS = [
  "What did I spend Tuesday on?",
  "Add a task to prep the demo for Friday, about an hour.",
  "Start the focus timer on the report."
];

export function Interop() {
  return (
    <Section id="interop">
      <SectionHead
        kicker="Interoperable"
        title="Your other agents get the same keys."
        lede="Yolo ships an MCP server over the very same database the app uses. Claude Desktop, Claude Code and Cursor can read your record and manage it — through the app's own rules, so an agent's edits are indistinguishable from your own."
      />

      <Reveal delay={0.06} className="mt-14 grid items-start gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <div className="card overflow-hidden">
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <Terminal className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <p className="font-mono text-[11.5px] text-fg-muted">claude_desktop_config.json</p>
          </div>
          <div className="px-4 py-4">
            <CodeBlock lines={CONFIG} />
          </div>
          <div className="border-t border-line px-4 py-4">
            <p className="kicker mb-3 text-[10px]">Then ask, from anywhere</p>
            <ul className="space-y-2">
              {ASKS.map((ask) => (
                <li key={ask} className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-[13px]">
                  {ask}
                </li>
              ))}
            </ul>
          </div>
          <div className="flex items-center gap-2 border-t border-line bg-surface-2/60 px-4 py-3 font-mono text-[11px] text-fg-subtle">
            <Lock className="h-3 w-3" aria-hidden="true" />
            YOLO_MCP_READONLY=1 — writes unregistered, database opened read-only.
          </div>
        </div>

        <div className="space-y-6">
          <div className="card p-5">
            <div className="flex items-center gap-2">
              <KeyRound className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <h3 className="h3">Bring your own model</h3>
            </div>
            <p className="mt-2.5 text-[13.5px] leading-[1.6] text-fg-muted">
              There is no Yolo inference service. You point the app at a provider, paste a key — or sign in with
              one click where OAuth exists — and it fetches that provider's own model list so you pick instead of
              guessing at an id.
            </p>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {PROVIDERS.map((provider) => (
                <span key={provider} className="chip">
                  {provider}
                </span>
              ))}
            </div>
          </div>

          <div className="card p-5">
            <div className="flex items-center gap-2">
              <Plug className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <h3 className="h3">Including the ones on your own machine</h3>
            </div>
            <p className="mt-2.5 text-[13.5px] leading-[1.6] text-fg-muted">
              Ollama and LM Studio are first-class entries in the catalog, and any OpenAI-compatible endpoint is
              a single custom base URL. Switching providers keeps each one's credentials where you left them.
            </p>
          </div>
        </div>
      </Reveal>
    </Section>
  );
}
