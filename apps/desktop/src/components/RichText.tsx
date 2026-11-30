"use client";
import { Check, Copy } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { langFor, useHighlight } from "@/lib/highlight";
import { usePrefs } from "@/lib/prefs";

/** A small copy button that confirms with a check mark for a moment. */
export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm"
      aria-label={label}
      title={label}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        });
      }}
      style={{ width: 26, padding: 0, color: done ? "var(--ok)" : undefined }}
    >
      {done ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}

function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  const { prefs } = usePrefs();
  const lines = code.replace(/\n$/, "").split("\n");
  const tokens = useHighlight([lines], lang ? langFor(`x.${lang}`) ?? langFor(lang) ?? lang : undefined, prefs.theme)?.[0];
  return (
    <div className="codeblock">
      <div className="codeblock-bar">
        <span className="meta mono" style={{ fontSize: 11 }}>{lang ?? ""}</span>
        <CopyButton text={lines.join("\n")} label="Copy code" />
      </div>
      <pre className="scroll">
        <code className="mono">
          {lines.map((l, i) => (
            <div key={i}>
              {tokens?.[i] ? tokens[i]!.map((t, k) => <span key={k} style={{ color: t.color }}>{t.content}</span>) : l || " "}
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
}

const components: Components = {
  // react-markdown calls `pre` for fenced blocks and `code` for both kinds; the block case is handled in `pre`.
  pre({ children }) {
    const child = (Array.isArray(children) ? children[0] : children) as { props?: ComponentProps<"code"> } | undefined;
    const cls = child?.props?.className ?? "";
    const code = String(child?.props?.children ?? "");
    return <CodeBlock code={code} lang={/language-([\w+-]+)/.exec(cls)?.[1]} />;
  },
  code({ children, className }) {
    return <code className={className}>{children}</code>;
  },
  table({ children }) {
    return <div className="table-wrap scroll"><table>{children}</table></div>;
  },
  a({ href, children }) {
    // Only web links are clickable. Anything else (javascript:, file:, relative) is shown as plain text.
    return href && /^https?:\/\//i.test(href) ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <span>{children as ReactNode}</span>;
  },
};

/** The agent's prose. Full CommonMark plus GitHub tables, task lists and strikethrough. Raw HTML is never rendered. */
export function RichText({ text, caret }: { text: string; caret?: boolean }) {
  return (
    <div className={`prose${caret ? " streaming" : ""}`}>
      <Markdown remarkPlugins={[remarkGfm]} components={components}>{text}</Markdown>
    </div>
  );
}
