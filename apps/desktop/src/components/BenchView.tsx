"use client";
import type { BenchReport, BenchRun } from "@flint/core";
import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};
const fmtTokens = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(Math.round(n)));
const fmtTime = (ms: number) => (ms < 60000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.floor(ms / 60000)}m ${String(Math.round((ms % 60000) / 1000)).padStart(2, "0")}s`);

function stats(run: BenchRun) {
  const o = run.outcomes;
  return {
    passed: o.filter((x) => x.pass).length,
    total: o.filter((x) => !x.noResult).length,
    noResult: o.filter((x) => x.noResult).length,
    steps: median(o.map((x) => x.steps)),
    tokens: median(o.map((x) => x.tokens)),
    cost: median(o.map((x) => x.costUsd)),
    ms: median(o.map((x) => x.ms)),
  };
}

export function BenchView() {
  const [report, setReport] = useState<BenchReport | null | undefined>();
  useEffect(() => {
    fetch("/api/bench").then((r) => r.json()).then((b: { report: BenchReport | null }) => setReport(b.report), () => setReport(null));
  }, []);

  return (
    <main className="main">
      <header className="topbar">
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <h1 className="serif" style={{ margin: 0, fontSize: 22, lineHeight: 1.1 }}>Benchmarks</h1>
          {report && <div className="meta mono" style={{ fontSize: 11 }}>{report.tasks.length} tasks · same repository snapshot and same prompt for every run · {new Date(report.startedAt).toLocaleString()}</div>}
        </div>
      </header>
      <div className="scroll" style={{ flex: "1 1 0", minHeight: 0, padding: "24px 32px 40px", display: "flex", flexDirection: "column", gap: 20 }}>
        {report === undefined && <span className="meta">Loading…</span>}
        {report === null && (
          <div className="card" style={{ padding: 28, maxWidth: 640, display: "flex", flexDirection: "column", gap: 12 }}>
            <h2 className="serif" style={{ margin: 0, fontSize: 20 }}>No benchmark runs yet</h2>
            <p style={{ margin: 0, lineHeight: 1.6, color: "var(--t2)" }}>The benchmark gives every agent the same small coding tasks and lets hidden tests decide who passed. Run it from the project folder, then come back here:</p>
            <pre className="code" style={{ margin: 0, padding: "12px 14px", borderRadius: "var(--r2)", background: "var(--bg-0)", border: "1px solid var(--line)", color: "var(--t1)" }}>npm run bench -- --backends opencode,claude-code</pre>
            <p className="meta" style={{ margin: 0, lineHeight: 1.6 }}>Each task runs in a fresh copy of a small repository. Claude Code runs use your subscription, so start with one or two tasks to see the cost.</p>
          </div>
        )}
        {report && <BenchTables report={report} />}
      </div>
    </main>
  );
}

export function BenchTables({ report }: { report: BenchReport }) {
  return (
    <>
            <section className="card" style={{ padding: "8px 0 6px", overflow: "hidden" }} aria-label="Comparison">
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2.2fr) minmax(0,2.4fr) repeat(4, minmax(0,1fr))", gap: 16, padding: "12px 22px" }}>
                {["Backend", "Pass rate", "Median steps", "Median tokens", "Median cost", "Median time"].map((h) => <span key={h} className="label">{h}</span>)}
              </div>
              {report.runs.map((r) => {
                const s = stats(r);
                const pct = s.total ? (s.passed / s.total) * 100 : 0;
                return (
                  <div key={r.id} style={{ display: "grid", gridTemplateColumns: "minmax(0,2.2fr) minmax(0,2.4fr) repeat(4, minmax(0,1fr))", gap: 16, alignItems: "center", padding: "14px 22px", borderTop: "1px solid var(--line-soft)" }}>
                    <span style={{ display: "flex", flexDirection: "column", gap: 3 }}><span style={{ fontSize: 14, fontWeight: 600 }}>{r.label}</span>{r.model && <span className="meta mono" style={{ fontSize: 11 }}>{r.model}</span>}</span>
                    <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <span style={{ flex: "1 1 0", height: 8, borderRadius: 4, background: "var(--bg-3)", overflow: "hidden" }}><span style={{ display: "block", width: `${pct}%`, height: "100%", background: "var(--spark)", transition: "width .6s var(--ease)" }} /></span>
                      <span className="mono" style={{ width: 44 }}>{s.passed}/{s.total}</span>
                      {s.noResult > 0 && <span className="meta" title="The provider stalled or errored before the agent did anything, so these are not counted as failures." style={{ whiteSpace: "nowrap" }}>+{s.noResult} no result</span>}
                    </span>
                    <span className="mono">{s.steps}</span><span className="mono">{fmtTokens(s.tokens)}</span><span className="mono">{s.cost ? `$${s.cost.toFixed(2)}` : "$0.00"}</span><span className="mono">{fmtTime(s.ms)}</span>
                  </div>
                );
              })}
            </section>

            <section className="card" style={{ padding: "20px 22px", display: "flex", flexDirection: "column", gap: 12 }} aria-label="Task by task">
              <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}><span className="label">Task by task</span><span className="meta">Same hidden tests decide every cell. A dash means no result: the provider stalled before the agent started.</span></div>
              <div style={{ display: "flex", gap: 8, paddingBottom: 4 }}>
                <span style={{ width: 170 }} />
                {report.runs.map((r) => <span key={r.id} className="meta" style={{ flex: "1 1 0", textAlign: "center", fontSize: 11 }}>{r.label}</span>)}
              </div>
              {report.tasks.map((t) => (
                <div key={t} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className="code" style={{ width: 170, color: "var(--t2)" }}>{t}</span>
                  {report.runs.map((r) => {
                    const o = r.outcomes.find((x) => x.task === t);
                    return (
                      <span key={r.id} style={{ flex: "1 1 0", display: "flex", justifyContent: "center" }} title={o?.error}>
                        <span style={{ display: "grid", placeItems: "center", width: 30, height: 26, borderRadius: 7, background: o && !o.noResult ? (o.pass ? "var(--ok-wash)" : "var(--bad-wash)") : "var(--bg-3)", color: o && !o.noResult ? (o.pass ? "var(--ok)" : "var(--bad)") : "var(--t3)" }}>
                          {o && !o.noResult ? (o.pass ? <Check size={14} /> : <X size={14} />) : "–"}
                        </span>
                      </span>
                    );
                  })}
                </div>
              ))}
            </section>
    </>
  );
}
