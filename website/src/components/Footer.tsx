import { Github } from "lucide-react";
import { DOWNLOAD, SITE } from "../lib/site";
import { LogoMark } from "./ui/Logo";

const LINKS = [
  { label: "GitHub", href: SITE.repo },
  { label: "Releases", href: DOWNLOAD.releases },
  { label: "Changelog", href: `${SITE.repo}/blob/main/CHANGELOG.md` },
  { label: "MCP server", href: `${SITE.repo}/tree/main/mcp` },
  { label: "AI architecture", href: `${SITE.repo}/blob/main/docs/ai-architecture.md` }
];

export function Footer() {
  return (
    <footer className="border-t border-line py-12">
      <div className="shell flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <LogoMark size={26} />
          <div>
            <p className="text-[14px] font-semibold">{SITE.name}</p>
            <p className="font-mono text-[11px] text-fg-subtle">{SITE.throughline}</p>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-x-5 gap-y-2" aria-label="Footer">
          {LINKS.map((link) => (
            <a
              key={link.label}
              href={link.href}
              target="_blank"
              rel="noreferrer"
              className="text-[13px] text-fg-muted transition-colors hover:text-fg"
            >
              {link.label}
            </a>
          ))}
          <a
            href={SITE.repo}
            target="_blank"
            rel="noreferrer"
            aria-label="GitHub"
            className="grid h-8 w-8 place-items-center rounded-lg border border-line text-fg-muted transition-colors hover:border-line-strong hover:text-fg"
          >
            <Github className="h-[14px] w-[14px]" aria-hidden="true" />
          </a>
        </nav>
      </div>
      <div className="shell mt-8">
        <p className="font-mono text-[11px] text-fg-subtle">
          © {new Date().getFullYear()} {SITE.name} · v{SITE.version}
        </p>
      </div>
    </footer>
  );
}
