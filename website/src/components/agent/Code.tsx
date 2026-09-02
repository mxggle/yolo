import { Fragment } from "react";

const TOKEN =
  /(\/\/[^\n]*)|("(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`)|\b(const|let|for|of|await|return|if|else|new)\b|\b(\d+)\b|([A-Za-z_$][\w$]*)(?=\s*\()/g;

/** Minimal JS highlighter — enough for the short programs the agent writes. */
export function CodeLine({ line }: { line: string }) {
  if (line.length === 0) return <span>&nbsp;</span>;

  const nodes: JSX.Element[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  TOKEN.lastIndex = 0;

  while ((match = TOKEN.exec(line)) !== null) {
    if (match.index > last) {
      nodes.push(<Fragment key={`t${last}`}>{line.slice(last, match.index)}</Fragment>);
    }
    const [text, comment, str, keyword, num] = match;
    const cls = comment ? "tok-com" : str ? "tok-str" : keyword ? "tok-key" : num ? "tok-num" : "tok-fn";
    nodes.push(
      <span key={`m${match.index}`} className={cls}>
        {text}
      </span>
    );
    last = match.index + text.length;
  }
  if (last < line.length) nodes.push(<Fragment key="tail">{line.slice(last)}</Fragment>);
  return <>{nodes}</>;
}

export function CodeBlock({ lines, className }: { lines: string[]; className?: string }) {
  return (
    <pre className={"code overflow-x-auto text-fg-muted " + (className ?? "")}>
      <code>
        {lines.map((line, i) => (
          <div key={i} className="whitespace-pre">
            <CodeLine line={line} />
          </div>
        ))}
      </code>
    </pre>
  );
}
