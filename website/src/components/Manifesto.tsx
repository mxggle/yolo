import { Reveal } from "./ui/Reveal";

const CLAIMS = [
  {
    title: "It reads the real thing",
    body: "Not a summary you pasted in. Today's tasks, their planned times, your backlog, thirty days of how long this kind of work actually takes you."
  },
  {
    title: "It changes things",
    body: "Creating, rescheduling, re-estimating, starting the clock. The reply isn't the work — the reply is what it tells you afterwards."
  },
  {
    title: "It stops where it should",
    body: "Every write crosses a gate you configured. Anything it can't cleanly undo waits for a click, no matter how confident it is."
  }
];

export function Manifesto() {
  return (
    <section id="agent" className="relative py-20 sm:py-28">
      <div className="shell">
        <Reveal>
          <div className="rule" aria-hidden="true" />
          <h2 className="h2 mx-auto mt-12 max-w-3xl text-center">
            Most assistants describe your day back to you.
            <br className="hidden sm:block" /> This one rearranges it.
          </h2>
          <dl className="mt-14 grid gap-10 md:grid-cols-3">
            {CLAIMS.map((claim, i) => (
              <div key={claim.title}>
                <p className="font-mono text-[11px] text-fg-subtle">0{i + 1}</p>
                <dt className="h3 mt-3">{claim.title}</dt>
                <dd className="mt-2 text-[14px] leading-[1.65] text-fg-muted">{claim.body}</dd>
              </div>
            ))}
          </dl>
        </Reveal>
      </div>
    </section>
  );
}
