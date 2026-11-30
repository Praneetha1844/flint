"use client";
import { ArrowDown, History } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { BACKEND_LABEL, baseName, usePrefs } from "@/lib/prefs";
import { isDestructive, pendingApprovals } from "@/lib/reduce";
import { useSession } from "@/lib/useSession";
import { BlockView } from "./Blocks";
import { ChangesPanel } from "./ChangesPanel";
import { Composer, ModeSeg } from "./Composer";

export function SessionView({ id }: { id: string }) {
  const { state, live } = useSession(id);
  const { prefs, set } = usePrefs();
  const scroller = useRef<HTMLDivElement>(null);
  const [follow, setFollow] = useState(true);
  const toasted = useRef(0);

  const who = BACKEND_LABEL[state.backend ?? ""] ?? state.backend ?? "Agent";
  const first = state.blocks.find((b) => b.kind === "user");
  const pending = pendingApprovals(state);
  const touched = state.blocks.filter((b) => b.kind === "tool" && b.status !== "running").length + (state.running ? 0 : 1);

  // Keep the newest content in view until the user scrolls up, then offer a way back.
  useEffect(() => {
    const el = scroller.current;
    if (el && follow) el.scrollTo({ top: el.scrollHeight });
  }, [state.blocks, follow]);

  useEffect(() => {
    const blocked = state.blocks.filter((b) => b.kind === "blocked");
    if (blocked.length > toasted.current) toast.error(`Blocked: ${blocked[blocked.length - 1]!.summary}`, { description: "It matches a rule that is never allowed." });
    toasted.current = blocked.length;
  }, [state.blocks]);

  const decide = useCallback((approvalId: string, decision: "once" | "always" | "deny") => void api.approve(id, approvalId, decision).catch((e: Error) => toast.error(e.message)), [id]);

  // Keyboard answers for the oldest pending approval: Y, A, N.
  useEffect(() => {
    const next = pending[0];
    if (!next) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("textarea, input, [contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "n") decide(next.id, "deny");
      else if (!isDestructive(next.tool, next.summary) && k === "y") decide(next.id, "once");
      else if (!isDestructive(next.tool, next.summary) && k === "a") decide(next.id, "always");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, decide]);

  const send = (text: string) => {
    setFollow(true);
    api.message(id, text, prefs.mode).catch((e: Error) => toast.error(e.message));
  };

  const status = state.running ? (pending.length ? "Waiting for you" : "Running") : state.doneReason === "error" ? "Failed" : state.doneReason === "aborted" ? "Stopped" : state.blocks.length ? "Done" : "";

  return (
    <>
      <main className="main">
        <header className="topbar">
          <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
            <h1 className="serif" style={{ margin: 0, fontSize: 22, lineHeight: 1.1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{first?.kind === "user" ? first.text : "Session"}</h1>
            <div className="meta mono" style={{ fontSize: 11 }}>{state.workspace ? baseName(state.workspace) : ""} · {who}{status ? ` · ${status.toLowerCase()}` : ""}</div>
          </div>
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
            {live === false && <span className="chip">Read only</span>}
            <Link href={`/s/${id}/replay`} className="btn btn-ghost"><History size={14} /> Replay</Link>
            {live && <ModeSeg mode={prefs.mode} onChange={(m) => set({ mode: m })} />}
          </div>
        </header>

        <div ref={scroller} className="scroll" style={{ flex: "1 1 0", minHeight: 0, padding: "28px 32px 8px", display: "flex", flexDirection: "column", gap: 20 }} onScroll={(e) => { const el = e.currentTarget; setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 80); }}>
          {live === null && <div className="meta">Connecting…</div>}
          {state.blocks.map((b, i) => (
            <BlockView key={i} b={b} prev={state.blocks[i - 1]} isLast={i === state.blocks.length - 1} running={state.running} who={who} workspace={state.workspace} onDecide={decide} />
          ))}
          {state.running && state.blocks.length > 0 && state.blocks[state.blocks.length - 1]!.kind === "user" && <div className="meta"><span className="caret" /> {who} is starting…</div>}
        </div>

        <div style={{ flex: "none", padding: "12px 32px 24px", position: "relative" }}>
          {!follow && state.running && (
            <button type="button" className="chip chip-spark" onClick={() => { setFollow(true); scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" }); }} style={{ position: "absolute", left: "50%", top: -18, transform: "translateX(-50%)", height: 30, padding: "0 14px", cursor: "pointer" }}>
              Jump to latest <ArrowDown size={12} />
            </button>
          )}
          {live === false ? (
            <div className="card" style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }}>
              <span className="meta" style={{ fontSize: 13 }}>This session ended when Flint last closed. Replay it, or start a new one.</span>
              <Link href="/" className="btn btn-spark" style={{ marginLeft: "auto" }}>New session</Link>
            </div>
          ) : (
            <Composer running={state.running} disabled={live !== true} placeholder={state.running ? "Steer the run, or queue what comes next" : "Ask for the next change"} who={who} mode={prefs.mode} onMode={(m) => set({ mode: m })} usage={state.usage} onSend={send} onStop={() => void api.abort(id)} />
          )}
        </div>
      </main>
      <ChangesPanel id={id} refreshKey={touched} />
    </>
  );
}
