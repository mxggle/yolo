import { RotateCcw, ShieldAlert } from "lucide-react";
import { TOOLS, TOOL_GROUPS } from "../lib/agent";
import { Section, SectionHead } from "./ui/Section";
import { Reveal } from "./ui/Reveal";

const GROUP_ACCENT = {
  read: "text-primary",
  write: "text-accent",
  meta: "text-violet"
} as const;

export function Tools() {
  return (
    <Section id="tools">
      <SectionHead
        kicker="Tool surface"
        title="Nineteen things it can do to your day."
        lede="Not plugins, not integrations — the actual registry the model is handed each turn, one file per tool. Reads can run freely because they can't hurt you. Writes are the ones with the paperwork."
      />

      <Reveal delay={0.06} className="mt-14 overflow-hidden rounded-2xl border border-line">
        {TOOL_GROUPS.map((group) => {
          const tools = TOOLS.filter((tool) => tool.group === group.id);
          return (
            <div key={group.id}>
              <div className="flex items-baseline gap-3 border-b border-line bg-surface-2/60 px-5 py-2.5">
                <h3 className={"font-mono text-[11px] font-semibold uppercase tracking-[0.16em] " + GROUP_ACCENT[group.id]}>
                  {group.label}
                </h3>
                <p className="font-mono text-[11px] text-fg-subtle">{group.hint}</p>
                <p className="ml-auto font-mono text-[11px] text-fg-subtle">{tools.length}</p>
              </div>
              <ul>
                {tools.map((tool) => (
                  <li
                    key={tool.name}
                    className="grid gap-x-6 gap-y-1 border-b border-line/60 px-5 py-3.5 last:border-b-0 sm:grid-cols-[190px_minmax(0,1fr)_140px] sm:items-baseline"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="font-mono text-[12.5px] font-semibold">{tool.name}</code>
                      {tool.destructive ? (
                        <span className="tag bg-danger-soft text-danger">
                          <ShieldAlert className="h-2.5 w-2.5" aria-hidden="true" /> confirms
                        </span>
                      ) : null}
                      {tool.undoable ? (
                        <span className="tag bg-accent-soft text-accent">
                          <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" /> undoable
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[13.5px] leading-[1.5] text-fg-muted">{tool.blurb}</p>
                    <code className="font-mono text-[11px] text-fg-subtle sm:text-right">{tool.params}</code>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </Reveal>

      <Reveal delay={0.1} className="mt-8 grid gap-6 sm:grid-cols-3">
        <Note
          title="Reads run in parallel"
          body="Nothing about listing your tasks needs to wait for anything else, so the loop schedules reads concurrently and writes in order."
        />
        <Note
          title="Bad calls are just results"
          body="An unknown tool or an argument that fails its schema comes back as an error the model has to handle. One malformed item can't take down the turn."
        />
        <Note
          title="Adding one is a file"
          body="A tool is a name, a category, a zod schema, a prompt hint and an execute function. Register it and the catalog, the permission gate and the cards all pick it up."
        />
      </Reveal>
    </Section>
  );
}

function Note({ title, body }: { title: string; body: string }) {
  return (
    <div className="border-t border-line pt-4">
      <h4 className="text-[13.5px] font-semibold">{title}</h4>
      <p className="mt-1.5 text-[13px] leading-[1.6] text-fg-muted">{body}</p>
    </div>
  );
}
