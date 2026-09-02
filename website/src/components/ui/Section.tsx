import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { Reveal } from "./Reveal";

export function Section({
  id,
  children,
  className
}: {
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={cn("relative py-24 sm:py-32", className)}>
      <div className="shell relative">{children}</div>
    </section>
  );
}

export function SectionHead({
  kicker,
  title,
  lede,
  align = "left",
  className
}: {
  kicker: string;
  title: ReactNode;
  lede?: ReactNode;
  align?: "left" | "center";
  className?: string;
}) {
  return (
    <Reveal
      className={cn(
        "max-w-3xl",
        align === "center" && "mx-auto text-center",
        className
      )}
    >
      <p className="kicker">
        <span className="h-px w-6 bg-line-strong" aria-hidden="true" />
        {kicker}
      </p>
      <h2 className="h2 mt-5">{title}</h2>
      {lede ? <p className="lede mt-5">{lede}</p> : null}
    </Reveal>
  );
}
