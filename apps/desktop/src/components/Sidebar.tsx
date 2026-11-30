"use client";
import { FolderOpen, Gauge, Plug, Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import { BACKEND_LABEL, baseName, usePickFolder, usePoll, usePrefs } from "@/lib/prefs";
import { Mark } from "./Mark";

const STATUS: Record<string, { dot: string; text: string }> = {
  running: { dot: "run", text: "running" },
  waiting: { dot: "wait", text: "needs approval" },
  done: { dot: "ok", text: "done" },
  error: { dot: "bad", text: "failed" },
  interrupted: { dot: "", text: "interrupted" },
};

function ago(ms: number): string {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

export function Sidebar() {
  const pathname = usePathname();
  const { prefs } = usePrefs();
  const pick = usePickFolder();
  const [sessions] = usePoll(api.sessions, 3000);
  const nav = [
    { href: "/settings", label: "Providers and settings", icon: Plug, key: "P" },
    { href: "/bench", label: "Benchmarks", icon: Gauge, key: "B" },
  ];

  return (
    <aside className="sidebar">
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "2px 6px" }}>
        <Mark />
        <span className="serif" style={{ fontSize: 18, lineHeight: 1, letterSpacing: "-0.02em" }}>Flint</span>
        <span className="kbd" style={{ marginLeft: "auto" }}>Ctrl K</span>
      </div>

      <button type="button" className="btn" onClick={pick} style={{ width: "100%", height: 48, justifyContent: "flex-start", padding: "0 12px" }} title="Choose the project folder the agent works in">
        <FolderOpen size={16} />
        <span style={{ display: "flex", flexDirection: "column", gap: 3, textAlign: "left", minWidth: 0 }}>
          <span style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>{prefs.workspace ? baseName(prefs.workspace) : "Choose a folder"}</span>
          <span className="meta mono" style={{ fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", maxWidth: 170 }}>{prefs.workspace || "The agent works only inside it"}</span>
        </span>
      </button>

      <Link href="/" className="btn btn-spark" style={{ width: "100%", height: 38 }}>
        <Plus size={16} /> New session
      </Link>

      <div className="label" style={{ padding: "6px 8px 0" }}>Sessions</div>
      <nav className="scroll" style={{ display: "flex", flexDirection: "column", gap: 2, minHeight: 0, flex: "1 1 0" }} aria-label="Sessions">
        {sessions?.length === 0 && <div style={{ padding: 10, lineHeight: 1.5, color: "var(--t3)" }}>Nothing yet. Sessions you start appear here and stay replayable.</div>}
        {sessions?.map((s) => {
          const st = STATUS[s.status] ?? STATUS.interrupted!;
          const on = pathname.startsWith(`/s/${s.id}`);
          return (
            <Link key={s.id} href={`/s/${s.id}`} className={`row${on ? " on" : ""}`}>
              <span className={`dot ${st.dot}`} style={{ marginTop: 5 }} />
              <span style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                <span style={{ fontSize: 13, fontWeight: 500, lineHeight: 1.3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.title}</span>
                <span className="meta">{BACKEND_LABEL[s.backend] ?? s.backend} · {st.text} · {ago(s.startedAt)}</span>
              </span>
            </Link>
          );
        })}
      </nav>

      <div style={{ display: "flex", flexDirection: "column", gap: 2, paddingTop: 10, borderTop: "1px solid var(--line-soft)" }}>
        {nav.map((n) => (
          <Link key={n.href} href={n.href} className={`navrow${pathname.startsWith(n.href) ? " on" : ""}`}>
            <n.icon size={15} /> {n.label}
          </Link>
        ))}
      </div>
    </aside>
  );
}

