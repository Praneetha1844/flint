import type { ReactNode } from "react";

// shortcut: handles paragraphs, bullet lists, fenced code, `inline code` and **bold** only. Swap in a full
// streaming markdown renderer if tables, links or nested lists start to matter.
function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>;
    return part;
  });
}

export function RichText({ text, caret }: { text: string; caret?: boolean }) {
  const out: ReactNode[] = [];
  const parts = text.split(/```/);
  parts.forEach((chunk, i) => {
    if (i % 2 === 1) {
      const code = chunk.replace(/^[^\n]*\n/, ""); // drop the language tag line
      out.push(<pre key={i}><code className="mono">{code.replace(/\n$/, "")}</code></pre>);
      return;
    }
    for (const para of chunk.split(/\n{2,}/)) {
      const lines = para.split("\n").filter((l) => l.trim());
      if (!lines.length) continue;
      if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
        out.push(<ul key={`${i}-${out.length}`}>{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\s*[-*]\s+/, ""))}</li>)}</ul>);
      } else out.push(<p key={`${i}-${out.length}`}>{inline(lines.join(" "))}</p>);
    }
  });
  return (
    <div className="prose">
      {out}
      {caret && <span className="caret" aria-hidden="true" />}
    </div>
  );
}
