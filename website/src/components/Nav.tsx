import { useEffect, useState } from "react";
import { ArrowUpRight, Github, Menu, X } from "lucide-react";
import { DOWNLOAD, NAV_LINKS, SITE } from "../lib/site";
import { cn } from "../lib/cn";
import { LogoMark } from "./ui/Logo";
import { ThemeToggle } from "./ui/ThemeToggle";

export function Nav() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <header className={cn("fixed inset-x-0 top-0 z-50 transition-colors duration-300", scrolled && "nav-solid")}>
      <div className="shell flex h-[68px] items-center justify-between gap-6">
        <a href="#top" className="flex items-center gap-2.5" aria-label="Yolo home">
          <LogoMark size={28} />
          <span className="text-[16px] font-semibold tracking-[-0.02em]">Yolo</span>
          <span className="chip hidden sm:inline-flex">v{SITE.version}</span>
        </a>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Sections">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded-lg px-3 py-2 text-[14px] font-medium text-fg-muted transition-colors hover:text-fg"
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <a
            href={SITE.repo}
            target="_blank"
            rel="noreferrer"
            aria-label="Yolo on GitHub"
            className="hidden h-9 w-9 place-items-center rounded-lg border border-line text-fg-muted transition-colors hover:border-line-strong hover:text-fg sm:grid"
          >
            <Github className="h-[15px] w-[15px]" aria-hidden="true" />
          </a>
          <a href="#download" className="btn btn-primary btn-sm hidden sm:inline-flex">
            Download
          </a>
          <button
            type="button"
            className="grid h-9 w-9 place-items-center rounded-lg border border-line text-fg-muted md:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
          >
            {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {open ? (
        <div className="fixed inset-x-0 top-[68px] bottom-0 z-40 border-t border-line bg-bg/95 backdrop-blur-xl md:hidden">
          <nav className="shell flex flex-col gap-1 py-6" aria-label="Sections">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="flex items-center justify-between rounded-xl border border-line bg-surface px-4 py-3.5 text-[15px] font-medium"
              >
                {link.label}
                <ArrowUpRight className="h-4 w-4 text-fg-subtle" aria-hidden="true" />
              </a>
            ))}
            <a href="#download" onClick={() => setOpen(false)} className="btn btn-primary mt-3">
              Download for macOS
            </a>
            <a href={DOWNLOAD.releases} target="_blank" rel="noreferrer" className="btn btn-ghost">
              All releases
            </a>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
