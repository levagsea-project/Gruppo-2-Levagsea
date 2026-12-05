// A rule's text as the ruleset writes it: paragraphs, indented lists and pipe tables, with **bold**. A small
// renderer of our own instead of a Markdown library: the shape of the ruleset is known, and React escapes every
// string, so nothing in the text can become markup.
import type { ReactNode } from "react";

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part,
  );
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function RuleText({ text }: { text: string }) {
  const lines = text.split("\n");
  const out: ReactNode[] = [];
  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    if (line.trim().startsWith("|")) {
      const rows: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) rows.push(lines[i++]);
      const [head, , ...body] = rows;
      out.push(
        <table key={i} className="rule-table">
          <thead>
            <tr>{cells(head).map((c, j) => <th key={j}>{inline(c)}</th>)}</tr>
          </thead>
          <tbody>
            {body.map((r, k) => (
              <tr key={k}>{cells(r).map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>
            ))}
          </tbody>
        </table>,
      );
      continue;
    }
    const item = /^(\s*)(?:-|\d+\.)\s+(.*)$/.exec(line);
    if (item) {
      const depth = Math.floor(item[1].length / 4);
      out.push(
        <p key={i} className="rule-item" style={{ marginLeft: `${depth * 1.25 + 1}rem` }}>
          {/^\s*-/.test(line) ? "• " : `${/^\s*(\d+)\./.exec(line)?.[1]}. `}
          {inline(item[2])}
        </p>,
      );
    } else if (line.trim()) {
      out.push(<p key={i}>{inline(line)}</p>);
    }
    i++;
  }
  return <div className="rule-text">{out}</div>;
}
