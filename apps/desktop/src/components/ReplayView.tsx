"use client";
import type { FlintEvent } from "@flint/core";
import { motion } from "motion/react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { BACKEND_LABEL } from "@/lib/prefs";
import { reduceAll } from "@/lib/reduce";
import { BlockView } from "./Blocks";

type Logged = FlintEvent & { ts: number };
const SPEEDS = [1, 2, 4];
const clock = (ms: number) => `${String(Math.floor(ms / 60000)).padStart(2, "0")}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

function tickColor(e: FlintEvent): { color: string; h: number } {
  if (e.type === "approval_request") return { color: "var(--spark)", h: 32 };
  if (e.type === "error" || e.type === "blocked") return { color: "var(--bad)", h: 28 };
  if (e.type === "tool_call") {
    const edit = /write|edit|multi/i.test(e.name);
    return edit ? { color: "var(--ok)", h: 26 } : /bash|powershell|run/i.test(e.name) ? { color: "var(--t1)", h: 22 } : { color: "var(--t3)", h: 18 };
  }
  return { color: "var(--bg-3)", h: 10 };
}

/** Replays a session from its log. It reads the file and never calls a model, so it is free and exact. */
export function ReplayView({ id }: { id: string }) {
  const [events, setEvents] = useState<Logged[]>();
  const [error, setError] = useState<string>();
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const scroller = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.log(id).then((e) => { setEvents(e); setIdx(e.length); }, (e: Error) => setError(e.message));
  }, [id]);

  // Playback advances by the real gaps between events, scaled by speed and capped so long idle stretches are skipped.
  useEffect(() => {
    if (!playing || !events) return;
    if (idx >= events.length) return setPlaying(false);
    const gap = Math.min(Math.max((events[idx]!.ts - (events[idx - 1]?.ts ?? events[idx]!.ts)) / speed, 25), 600);
    const t = setTimeout(() => setIdx((i) => i + 1), gap);
    return () => clearTimeout(t);
  }, [playing, idx, events, speed]);

  const shown = useMemo(() => (events ? reduceAll(events.slice(0, idx)) : undefined), [events, idx]);
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight }); }, [shown]);

  if (error) return <main className="main"><div style={{ padding: 32 }} className="meta">{error}</div></main>;
  if (!events || !shown) return <main className="main"><div style={{ padding: 32 }} className="meta">Loading the log…</div></main>;

  const t0 = events[0]?.ts ?? 0;
  const span = Math.max((events[events.length - 1]?.ts ?? t0) - t0, 1);
  const at = idx > 0 ? events[idx - 1] : undefined;
  const seekTo = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    const target = t0 + ((clientX - r.left) / r.width) * span;
    setIdx(Math.max(0, events.filter((e) => e.ts <= target).length));
  };
  const who = BACKEND_LABEL[shown.backend ?? ""] ?? shown.backend ?? "Agent";

  return (
    <>
      <main className="main">
        <header className="topbar">
          <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
            <h1 className="serif" style={{ margin: 0, fontSize: 22, lineHeight: 1.1 }}>Replay</h1>
            <div className="meta mono" style={{ fontSize: 11 }}>{who} · {clock(span)} · {events.length} events</div>
          </div>
          <span className="chip">Replay · read only</span>
          <Link href={`/s/${id}`} className="btn btn-ghost" style={{ marginLeft: "auto" }}>Back to session</Link>
        </header>

        <div ref={scroller} className="scroll" style={{ flex: "1 1 0", minHeight: 0, padding: "26px 32px 8px", display: "flex", flexDirection: "column", gap: 20 }}>
          {shown.blocks.map((b, i) => <BlockView key={i} b={b} prev={shown.blocks[i - 1]} isLast={false} running={false} who={who} workspace={shown.workspace} onDecide={() => {}} />)}
        </div>

        <div style={{ flex: "none", padding: "12px 32px 24px" }}>
          <div className="card" style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 14 }} role="group" aria-label="Replay controls">
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <button type="button" className="btn btn-ghost" aria-label="Previous event" style={{ width: 34, padding: 0 }} onClick={() => { setPlaying(false); setIdx((i) => Math.max(0, i - 1)); }}><ChevronLeft size={16} /></button>
              <button type="button" className="btn btn-spark" aria-label={playing ? "Pause" : "Play"} style={{ width: 40, height: 40, padding: 0, borderRadius: "50%" }} onClick={() => { if (idx >= events.length) setIdx(0); setPlaying((p) => !p); }}>{playing ? <Pause size={16} /> : <Play size={16} fill="currentColor" />}</button>
              <button type="button" className="btn btn-ghost" aria-label="Next event" style={{ width: 34, padding: 0 }} onClick={() => { setPlaying(false); setIdx((i) => Math.min(events.length, i + 1)); }}><ChevronRight size={16} /></button>
              <span className="mono" style={{ fontSize: 13, marginLeft: 6 }}>{clock(at ? at.ts - t0 : 0)} <span style={{ color: "var(--t3)" }}>/ {clock(span)}</span></span>
              <div className="seg" style={{ marginLeft: "auto" }} role="group" aria-label="Speed">
                {SPEEDS.map((s) => <button key={s} type="button" className={speed === s ? "on" : ""} onClick={() => setSpeed(s)}>{s}×</button>)}
              </div>
            </div>
            <div
              ref={track}
              role="slider"
              tabIndex={0}
              aria-label="Position in the session"
              aria-valuemin={0}
              aria-valuemax={events.length}
              aria-valuenow={idx}
              style={{ position: "relative", height: 46, cursor: "pointer", touchAction: "none" }}
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setPlaying(false); seekTo(e.clientX); }}
              onPointerMove={(e) => e.buttons === 1 && seekTo(e.clientX)}
              onKeyDown={(e) => { if (e.key === "ArrowLeft") setIdx((i) => Math.max(0, i - 1)); if (e.key === "ArrowRight") setIdx((i) => Math.min(events.length, i + 1)); }}
            >
              <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 2, background: "var(--line)" }} />
              <div style={{ position: "absolute", left: 0, bottom: 0, height: 2, background: "var(--spark)", width: `${at ? ((at.ts - t0) / span) * 100 : 0}%` }} />
              {events.map((e, i) => {
                const { color, h } = tickColor(e);
                return <span key={i} style={{ position: "absolute", bottom: 6, left: `${Math.min(((e.ts - t0) / span) * 100, 99.6)}%`, width: 3, height: h, borderRadius: 1, background: color, opacity: i < idx ? 1 : 0.35 }} />;
              })}
              <motion.span layout={false} animate={{ left: `${at ? ((at.ts - t0) / span) * 100 : 0}%` }} transition={{ type: "spring", stiffness: 500, damping: 40 }} style={{ position: "absolute", bottom: -6, width: 14, height: 14, marginLeft: -7, borderRadius: "50%", background: "var(--spark)", boxShadow: "0 0 0 4px var(--spark-wash)" }} />
            </div>
          </div>
        </div>
      </main>

      <aside className="panel">
        <div className="tabs" style={{ alignItems: "center" }}><span className="label" style={{ color: "var(--t2)" }}>Event inspector</span><span className="meta mono" style={{ marginLeft: "auto" }}>{idx} of {events.length}</span></div>
        <div className="scroll" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14, flex: "1 1 0", minHeight: 0 }}>
          {at ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}><span className="chip chip-spark">{at.type}</span><span className="meta mono">+{((at.ts - t0) / 1000).toFixed(1)} s</span></div>
              <pre className="code" style={{ margin: 0, padding: "14px 16px", borderRadius: "var(--r2)", background: "var(--bg-0)", border: "1px solid var(--line-soft)", whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 420, overflow: "auto" }}>{JSON.stringify(at, null, 2).slice(0, 4000)}</pre>
              <p style={{ margin: 0, lineHeight: 1.55, color: "var(--t2)" }}>Every event is one line in the session's log file. Replay reads that file and never calls a model, so it costs nothing and always matches what happened.</p>
            </>
          ) : <span className="meta">Press play or drag the timeline.</span>}
        </div>
      </aside>
    </>
  );
}
