"use client";
import type { DetectedCli } from "@flint/core";
import { Check, Loader2 } from "lucide-react";
import { useState } from "react";
import { api, type BackendChoice, type ProvidersInfo, type TestResult } from "@/lib/api";
import { usePrefs } from "@/lib/prefs";

type Row = { choice: BackendChoice; label: string; sub: string; blurb: string; present: boolean; hasAdapter: boolean };

export function providerRows(info?: ProvidersInfo): { rows: Row[]; later: DetectedCli[] } {
  const cli = (id: string) => info?.clis.find((c) => c.id === id);
  const cc = cli("claude-code");
  const oc = cli("opencode");
  return {
    rows: [
      { choice: "claude-code", label: "Claude Code", sub: cc?.version ? `${cc.version} · installed` : "not found on PATH", blurb: "Uses your existing login. Approvals appear in Flint.", present: !!cc?.found, hasAdapter: true },
      { choice: "opencode", label: "OpenCode", sub: oc?.version ? `${oc.version} · installed` : "not found on PATH", blurb: "Runs with its own configured providers. Approvals appear in Flint.", present: !!oc?.found, hasAdapter: true },
      { choice: "native-anthropic", label: "Flint · Anthropic", sub: info?.keys.anthropic ? "API key saved" : "no API key", blurb: "Flint's own agent on the Anthropic API.", present: !!info?.keys.anthropic, hasAdapter: true },
      { choice: "native-openai", label: "Flint · OpenAI", sub: info?.keys.openai ? "API key saved" : "no API key", blurb: "Flint's own agent on the OpenAI API.", present: !!info?.keys.openai, hasAdapter: true },
    ],
    later: (info?.clis ?? []).filter((c) => !c.hasAdapter),
  };
}

export function ProviderCards({ info, compact }: { info?: ProvidersInfo; compact?: boolean }) {
  const { prefs } = usePrefs();
  const [results, setResults] = useState<Partial<Record<BackendChoice, TestResult | "testing">>>({});
  const { rows, later } = providerRows(info);

  const test = async (choice: BackendChoice) => {
    setResults((r) => ({ ...r, [choice]: "testing" }));
    try {
      const res = await api.testProvider(choice, prefs.opencodeModel || undefined);
      setResults((r) => ({ ...r, [choice]: res }));
    } catch (e) {
      setResults((r) => ({ ...r, [choice]: { ok: false, message: e instanceof Error ? e.message : String(e), ms: 0 } }));
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: `repeat(${compact ? 3 : 2}, minmax(0, 1fr))`, gap: 12 }}>
      {rows.map((r) => {
        const res = results[r.choice];
        const testing = res === "testing";
        const done = res && res !== "testing" ? res : undefined;
        return (
          <div key={r.choice} className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10, opacity: info && !r.present && r.choice.startsWith("native") ? 0.85 : 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{r.label}</span>
              <span className={`chip ${done ? (done.ok ? "chip-ok" : "chip-bad") : r.present ? "" : ""}`} style={{ marginLeft: "auto", height: 22 }}>
                {testing ? <Loader2 size={12} className="spin" /> : done ? (done.ok ? <Check size={12} /> : <span className="dot bad" />) : <span className={`dot ${r.present ? "ok" : ""}`} />}
                {testing ? "Testing" : done ? (done.ok ? "Ready" : "Failed") : r.present ? "Installed" : "Not set up"}
              </span>
            </div>
            <div className="meta mono">{r.sub}</div>
            <div style={{ fontSize: 13, lineHeight: 1.5, color: done && !done.ok ? "var(--bad)" : "var(--t2)" }}>{done ? done.message : r.blurb}</div>
            {r.present && (
              <button type="button" className="btn btn-sm" style={{ alignSelf: "flex-start" }} disabled={testing} onClick={() => test(r.choice)} title="Sends one short prompt. Uses a few tokens.">
                {done ? "Test again" : "Test"}
              </button>
            )}
          </div>
        );
      })}
      {later.map((c) => (
        <div key={c.id} className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8, background: "var(--bg-1)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: "var(--t2)" }}>{c.label}</span>
            <span className="chip" style={{ marginLeft: "auto", height: 22 }}>{c.found ? "Detected" : "Not found"}</span>
          </div>
          <div className="meta mono">{c.version ?? "not on PATH"}</div>
          <div className="meta" style={{ fontSize: 13 }}>Adapter coming later.</div>
        </div>
      ))}
    </div>
  );
}
