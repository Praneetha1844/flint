"use client";
import NumberFlow from "@number-flow/react";
import { motion } from "motion/react";
import { FileDiff } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { langFor, useHighlight } from "@/lib/highlight";
import { usePrefs } from "@/lib/prefs";
import type { DiffLine, FileChange } from "@/server/changes";

const sign = { add: "+", del: "−", ctx: " ", hunk: "" } as const;

function Diff({ file }: { file: FileChange }) {
  const { prefs } = usePrefs();
  // Split into hunks; each is highlighted on its own.
  const hunks: DiffLine[][] = [];
  for (const l of file.lines) (l.kind === "hunk" ? hunks.push([l]) : (hunks[hunks.length - 1] ?? (hunks.push([]), hunks[0]!)).push(l));
  const tokens = useHighlight(hunks.map((h) => h.filter((l) => l.kind !== "hunk").map((l) => l.text)), langFor(file.path), prefs.theme);

  return (
    <div className="code" style={{ whiteSpace: "pre", width: "max-content", minWidth: "100%" }}>
      {hunks.map((h, hi) => {
        let n = 0;
        return h.map((l, i) => {
          if (l.kind === "hunk") return <div key={`${hi}-${i}`} className="meta mono" style={{ padding: "8px 20px", fontSize: 11 }}>{l.text}</div>;
          const toks = tokens?.[hi]?.[n++];
          return (
            <div key={`${hi}-${i}`} className={l.kind === "add" ? "add" : l.kind === "del" ? "del" : undefined} style={{ display: "flex", paddingRight: 16 }}>
              <span className="ln">{l.kind === "add" ? l.new : l.old}</span>
              <span style={{ width: 16, flex: "none", color: l.kind === "add" ? "var(--ok)" : l.kind === "del" ? "var(--bad)" : "var(--t3)" }}>{sign[l.kind]}</span>
              <span>{toks ? toks.map((t, k) => <span key={k} style={{ color: t.color, fontStyle: t.fontStyle && t.fontStyle & 1 ? "italic" : undefined }}>{t.content}</span>) : l.text}</span>
            </div>
          );
        });
      })}
    </div>
  );
}

/** Git changes in the session's workspace. `refreshKey` changes whenever the agent may have touched files. */
export function ChangesPanel({ id, refreshKey }: { id: string; refreshKey: number }) {
  const [data, setData] = useState<{ isGit: boolean; files: FileChange[] }>();
  const [sel, setSel] = useState<string>();

  useEffect(() => {
    const t = setTimeout(() => void api.changes(id).then(setData, () => {}), 500);
    return () => clearTimeout(t);
  }, [id, refreshKey]);

  const files = data?.files ?? [];
  const current = files.find((f) => f.path === sel) ?? files[0];
  const added = files.reduce((n, f) => n + f.added, 0);
  const removed = files.reduce((n, f) => n + f.removed, 0);

  return (
    <aside className="panel">
      <div className="tabs">
        <button type="button" className="tab on">Changes <span className="chip" style={{ height: 20, padding: "0 7px", marginLeft: 4 }}>{files.length}</span></button>
      </div>

      {data && !data.isGit && (
        <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 10, color: "var(--t2)", lineHeight: 1.55 }}>
          <FileDiff size={20} color="var(--t3)" />
          <span>This folder is not a git repository, so Flint cannot show a diff.</span>
          <span className="meta">Run <span className="mono">git init</span> in the project folder and changes will appear here as the agent works.</span>
        </div>
      )}
      {data?.isGit && files.length === 0 && <div style={{ padding: 24 }} className="meta">No changes yet. Edits the agent makes show up here.</div>}

      {files.length > 0 && (
        <>
          <div style={{ padding: "12px 12px 10px", display: "flex", flexDirection: "column", gap: 2, borderBottom: "1px solid var(--line-soft)", maxHeight: 190, overflow: "auto" }} className="scroll">
            {files.map((f) => (
              <button key={f.path} type="button" className={`row${current?.path === f.path ? " on" : ""}`} style={{ alignItems: "center", height: 32, padding: "0 10px" }} onClick={() => setSel(f.path)}>
                <span className={`chip ${f.status === "A" ? "chip-ok" : f.status === "D" ? "chip-bad" : ""}`} style={{ height: 18, padding: "0 6px", fontSize: 10 }}>{f.status}</span>
                <span className="code" style={{ color: "var(--t1)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", direction: "rtl", textAlign: "left" }}>{f.path}</span>
                <span className="mono" style={{ marginLeft: "auto", fontSize: 11, color: "var(--ok)" }}>+{f.added}</span>
                <span className="mono" style={{ fontSize: 11, color: "var(--bad)" }}>−{f.removed}</span>
              </button>
            ))}
          </div>
          <motion.div key={current?.path} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.12 }} className="scroll" style={{ flex: "1 1 0", minHeight: 0, paddingTop: 8 }}>
            {current && <Diff file={current} />}
          </motion.div>
          <div style={{ padding: "12px 20px", display: "flex", alignItems: "center", gap: 10, borderTop: "1px solid var(--line-soft)" }}>
            <span className="meta">{files.length} file{files.length === 1 ? "" : "s"}</span>
            <span className="meta mono" style={{ color: "var(--ok)" }}>+<NumberFlow value={added} /></span>
            <span className="meta mono" style={{ color: "var(--bad)" }}>−<NumberFlow value={removed} /></span>
          </div>
        </>
      )}
    </aside>
  );
}
