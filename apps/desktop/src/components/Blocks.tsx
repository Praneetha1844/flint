"use client";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronRight, ShieldAlert, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { isDestructive, type Block } from "@/lib/reduce";
import { Mark } from "./Mark";
import { CopyButton, RichText } from "./RichText";

type Tool = Extract<Block, { kind: "tool" }>;
type Approval = Extract<Block, { kind: "approval" }>;
export type Decide = (id: string, decision: "once" | "always" | "deny") => void;

// Flint's own tool names and the names Claude Code and OpenCode use, all shown the same way.
const LABEL: Record<string, string> = {
  read_file: "Read", read: "Read", write_file: "Write", write: "Write", edit_file: "Edit", edit: "Edit", multiedit: "Edit",
  list_dir: "List", list: "List", ls: "List", grep: "Search", glob: "Find", bash: "Run", powershell: "Run",
  todo_write: "Plan", todowrite: "Plan", webfetch: "Fetch", websearch: "Search web", task: "Sub-agent",
};
const label = (name: string) => LABEL[name.toLowerCase()] ?? name.charAt(0).toUpperCase() + name.slice(1);

/** Shows a path relative to the project folder, with forward slashes, when it is inside it. */
function shortPath(p: string, workspace?: string): string {
  const norm = (s: string) => s.replace(/\\/g, "/");
  const ws = workspace ? norm(workspace).replace(/\/$/, "") + "/" : "";
  const n = norm(p);
  return ws && n.toLowerCase().startsWith(ws.toLowerCase()) ? n.slice(ws.length) : n;
}

function toolSummary(input: unknown, workspace?: string): string {
  const i = (input ?? {}) as Record<string, unknown>;
  if (typeof i.command === "string") return i.command;
  const path = i.file_path ?? i.filePath ?? i.path ?? i.notebook_path;
  if (typeof path === "string") return shortPath(path, workspace);
  const v = i.pattern;
  return typeof v === "string" ? v : JSON.stringify(input ?? {}).slice(0, 90);
}

const secs = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

function Elapsed({ from }: { from?: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);
  return <>{from ? secs(now - from) : ""}</>;
}

export function ToolCard({ b, workspace }: { b: Tool; workspace?: string }) {
  const [open, setOpen] = useState(false);
  const running = b.status === "running";
  const out = b.output ?? "";
  const input = (b.input ?? {}) as Record<string, unknown>;
  const command = typeof input.command === "string" ? input.command : undefined;
  const target = command ? undefined : toolSummary(b.input, workspace);
  const answered = b.approval === "deny" ? "Denied" : b.approval === "always" ? "Always allowed" : b.approval === "once" ? "Approved" : undefined;
  return (
    <div className={`tool${open ? " open" : ""}${running ? " sheen" : ""}`} style={b.status === "error" ? { borderColor: "color-mix(in oklch, var(--bad) 40%, transparent)" } : undefined}>
      <button type="button" className="tool-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className={`dot ${running ? "run" : b.status === "error" ? "bad" : "ok"}`} style={{ flex: "none" }} />
        <span style={{ flex: "none" }}>{label(b.name)}</span>
        <span className="code" style={{ color: "var(--t3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0, flex: "1 1 0" }}>{toolSummary(b.input, workspace)}</span>
        {answered && <span className={`chip ${b.approval === "deny" ? "chip-bad" : ""}`} style={{ height: 20, padding: "0 8px", fontSize: 11, flex: "none" }}>{answered}</span>}
        <span className="meta mono" style={{ flex: "none", whiteSpace: "nowrap", color: running ? "var(--spark)" : undefined }}>{running ? <Elapsed from={b.startedAt} /> : b.ms ? secs(b.ms) : ""}</span>
        <ChevronRight className="chev" size={14} style={{ marginLeft: 0, flex: "none" }} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div className="tool-body" style={{ overflow: "hidden" }} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 32 }}>
            {(command || target) && (
              <div style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "10px 6px 10px 14px", borderBottom: "1px solid var(--line-soft)" }}>
                <pre className="code scroll" style={{ margin: 0, flex: "1 1 0", minWidth: 0, maxHeight: 200, whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: "var(--t1)" }}>
                  {command !== undefined && <span style={{ color: "var(--t3)" }}>$ </span>}{command ?? target}
                </pre>
                <CopyButton text={command ?? target ?? ""} label={command !== undefined ? "Copy command" : "Copy path"} />
              </div>
            )}
            <div className="meta" style={{ padding: "8px 14px 0", fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase" }}>Output</div>
            <pre className="code scroll" style={{ margin: 0, padding: "6px 14px 10px", maxHeight: 280, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {out ? (out.length > 6000 ? out.slice(0, 6000) + `
… ${out.length - 6000} more characters` : out) : running ? "Running…" : "(no output)"}
            </pre>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Press and hold for one second. Works with a pointer or with Enter and Space, so it stays keyboard accessible. */
function HoldButton({ onDone, children }: { onDone: () => void; children: ReactNode }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = () => {
    setHolding(true);
    timer.current = setTimeout(() => {
      setHolding(false);
      onDone();
    }, 1000);
  };
  const stop = () => {
    clearTimeout(timer.current);
    setHolding(false);
  };
  useEffect(() => stop, []);
  return (
    <button
      type="button"
      className={`btn btn-danger hold${holding ? " holding" : ""}`}
      style={{ width: 190, height: 38 }}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !e.repeat && start()}
      onKeyUp={stop}
      onBlur={stop}
    >
      {children}
    </button>
  );
}

export function ApprovalCard({ b, onDecide }: { b: Approval; onDecide: Decide }) {
  const destructive = isDestructive(b.tool, b.summary);
  const first = b.summary.trim().split(/\s+/)[0];
  if (b.decision) {
    const denied = b.decision === "deny";
    return (
      <div className="meta" style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {denied ? <X size={13} color="var(--bad)" /> : <Check size={13} color="var(--ok)" />}
        {denied ? "Denied" : b.decision === "always" ? "Always allowed" : "Approved once"}
        <span className="code" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.summary}</span>
      </div>
    );
  }
  return (
    <motion.section initial={{ opacity: 0, y: 8, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 380, damping: 32 }} className="card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14, borderColor: "var(--spark-line)", background: "color-mix(in oklch, var(--spark) 7%, var(--bg-2))" }} aria-label="Approval request">
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span className="chip chip-spark"><span className="dot run" />Needs approval</span>
        <span style={{ fontSize: 14, fontWeight: 600 }}>{b.tool === "bash" ? "Run this command?" : b.tool === "write_file" ? "Write this file?" : b.tool === "edit_file" ? "Edit this file?" : `Allow ${b.tool}?`}</span>
        {destructive && <span className="chip chip-bad" style={{ marginLeft: "auto" }}><ShieldAlert size={12} />Destructive</span>}
      </div>
      <div className="code" style={{ padding: "12px 14px", borderRadius: "var(--r2)", background: "var(--bg-0)", border: "1px solid var(--line)", color: "var(--t1)", overflowWrap: "anywhere" }}>
        {b.tool === "bash" && <span style={{ color: "var(--t3)" }}>$ </span>}{b.summary}
      </div>
      {b.detail && (
        <pre className="code scroll" style={{ margin: 0, maxHeight: 220, borderRadius: "var(--r2)", border: "1px solid var(--line-soft)", background: "var(--bg-1)", whiteSpace: "pre", padding: "6px 0" }}>
          {b.detail.split("\n").filter((l) => !/^(Index: |={5,}|--- |\+\+\+ )/.test(l)).map((l, i) => (
            <div key={i} className={l.startsWith("+") && !l.startsWith("+++") ? "add" : l.startsWith("-") && !l.startsWith("---") ? "del" : undefined} style={{ padding: "0 14px", color: /^[+-]/.test(l) ? "var(--t1)" : "var(--t3)" }}>{l || " "}</div>
          ))}
        </pre>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        {destructive ? (
          <>
            <HoldButton onDone={() => onDecide(b.id, "once")}>Hold to approve</HoldButton>
            <span className="meta">Press and hold for one second.</span>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-spark btn-lg" onClick={() => onDecide(b.id, "once")}>Approve once <span className="kbd" style={{ background: "transparent", color: "inherit", borderColor: "currentColor", opacity: 0.7 }}>Y</span></button>
            <button type="button" className="btn btn-lg" onClick={() => onDecide(b.id, "always")}>Always allow {b.tool === "bash" ? <span className="mono">{first}</span> : label(b.tool).toLowerCase()} <span className="kbd">A</span></button>
          </>
        )}
        <button type="button" className="btn btn-ghost btn-lg" style={{ marginLeft: "auto" }} onClick={() => onDecide(b.id, "deny")}>Deny <span className="kbd">N</span></button>
      </div>
    </motion.section>
  );
}

export function TodoCard({ todos }: { todos: Extract<Block, { kind: "todos" }>["todos"] }) {
  const done = todos.filter((t) => t.status === "done").length;
  return (
    <div className="card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="label">Plan</span><span className="meta">{done} of {todos.length} done</span>
        <div style={{ marginLeft: "auto", width: 96, height: 4, borderRadius: 2, background: "var(--bg-3)", overflow: "hidden" }}>
          <motion.div style={{ height: "100%", background: "var(--spark)" }} animate={{ width: `${todos.length ? (done / todos.length) * 100 : 0}%` }} transition={{ type: "spring", stiffness: 380, damping: 32 }} />
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {todos.map((t, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 10, color: t.status === "done" ? "var(--t3)" : "var(--t1)" }}>
            {t.status === "done" ? <Check size={16} color="var(--ok)" /> : t.status === "in_progress" ? <span className="dot run" style={{ margin: "0 4px" }} /> : <span style={{ width: 8, height: 8, margin: "0 4px", borderRadius: "50%", border: "1.5px solid var(--t3)" }} />}
            <span style={{ textDecoration: t.status === "done" ? "line-through" : "none" }}>{t.content}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Thinking({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" className="meta" onClick={() => setOpen((o) => !o)} style={{ background: "none", border: 0, padding: 0, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}>
        <ChevronRight size={12} style={{ transform: open ? "rotate(90deg)" : undefined, transition: "transform .24s var(--ease)" }} /> Thinking
      </button>
      {open && <p className="meta" style={{ margin: "6px 0 0 18px", lineHeight: 1.6, whiteSpace: "pre-wrap" }}>{text}</p>}
    </div>
  );
}

export function BlockView({ b, prev, isLast, running, who, workspace, onDecide }: { b: Block; prev?: Block; isLast: boolean; running: boolean; who: string; workspace?: string; onDecide: Decide }) {
  switch (b.kind) {
    case "user":
      return (
        <div className="rise" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div className="label">You</div>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{b.text}</p>
        </div>
      );
    case "agent":
      return (
        <div className="rise" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {prev?.kind === "user" && (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}><Mark size={16} /><span className="label" style={{ color: "var(--t2)" }}>{who}</span></div>
          )}
          <RichText text={b.text} caret={isLast && running} />
        </div>
      );
    case "thinking":
      return <Thinking text={b.text} />;
    case "note":
      return <div className="meta rise" style={{ textAlign: "center" }}>{b.text}</div>;
    case "tool":
      return <div className="rise"><ToolCard b={b} workspace={workspace} /></div>;
    case "todos":
      return <div className="rise"><TodoCard todos={b.todos} /></div>;
    case "approval":
      return <ApprovalCard b={b} onDecide={onDecide} />;
    case "blocked":
      return (
        <div className="card rise" style={{ padding: "12px 14px", display: "flex", alignItems: "center", gap: 10, borderColor: "color-mix(in oklch, var(--bad) 40%, transparent)", background: "var(--bad-wash)" }}>
          <ShieldAlert size={16} color="var(--bad)" />
          <span><span className="mono">{b.summary}</span> was blocked: {b.reason}. It is never allowed, in any mode.</span>
        </div>
      );
    case "error":
      return (
        <div className="card rise" style={{ padding: "12px 14px", borderColor: "color-mix(in oklch, var(--bad) 40%, transparent)", background: "var(--bad-wash)", color: "var(--bad)", overflowWrap: "anywhere" }}>{b.message}</div>
      );
  }
}
