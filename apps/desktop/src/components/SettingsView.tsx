"use client";
import { Shield } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { usePoll, usePrefs } from "@/lib/prefs";
import { MODES } from "./Composer";
import { ProviderCards } from "./ProviderCards";

function KeyRow({ provider, label, saved, onSaved }: { provider: "anthropic" | "openai"; label: string; saved: boolean; onSaved: () => void }) {
  const [key, setKey] = useState("");
  const save = async () => {
    try {
      // In the desktop app the key goes straight to the main process, which encrypts it. The page never stores it.
      if (window.flint) {
        if (!(await window.flint.saveKey(provider, key))) throw new Error("Could not save the key.");
      } else await api.saveKey(provider, key);
      setKey("");
      onSaved();
      toast.success(`${label} key saved`, { description: window.flint ? "Encrypted on this device." : "Kept in memory only (browser development mode)." });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <label htmlFor={`key-${provider}`} style={{ width: 90, fontSize: 13, fontWeight: 500 }}>{label}</label>
      <input id={`key-${provider}`} className="input" type="password" autoComplete="off" spellCheck={false} placeholder={saved ? "Saved. Paste a new key to replace it" : "Paste an API key"} value={key} onChange={(e) => setKey(e.target.value)} style={{ flex: "1 1 0" }} />
      <button type="button" className="btn" disabled={!key.trim()} onClick={() => void save()}>Save</button>
    </div>
  );
}

export function SettingsView() {
  const { prefs, set } = usePrefs();
  const [info, refresh] = usePoll(api.providers, 0);

  return (
    <main className="main">
      <header className="topbar"><h1 className="serif" style={{ margin: 0, fontSize: 22 }}>Providers and settings</h1></header>
      <div className="scroll" style={{ flex: "1 1 0", minHeight: 0, padding: "28px 40px 48px", display: "flex", flexDirection: "column", gap: 36 }}>
        <section style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 860 }}>
          <div>
            <h2 className="serif" style={{ margin: "0 0 6px", fontSize: 20 }}>Agents on this machine</h2>
            <p className="meta" style={{ margin: 0, fontSize: 13, lineHeight: 1.55, maxWidth: 640 }}>Flint drives these CLIs as they are. Each keeps its own login, and Flint never opens its credential files. "Installed" means the program was found. Press Test to confirm it actually answers.</p>
          </div>
          <ProviderCards info={info} />
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 4 }}>
            <label htmlFor="ocm" style={{ fontSize: 13, fontWeight: 500, whiteSpace: "nowrap" }}>OpenCode model</label>
            <input id="ocm" className="input" placeholder="provider/model, for example opencode/deepseek-v4.1-flash-free (empty uses OpenCode's default)" value={prefs.opencodeModel} onChange={(e) => set({ opencodeModel: e.target.value })} style={{ flex: "1 1 0" }} />
          </div>
        </section>

        <section style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 860 }}>
          <div>
            <h2 className="serif" style={{ margin: "0 0 6px", fontSize: 20 }}>Flint's own agent</h2>
            <p className="meta" style={{ margin: 0, fontSize: 13, lineHeight: 1.55, maxWidth: 640 }}>Flint's own loop calls a model API directly, so it needs a key. Keys are never shown again after saving.</p>
          </div>
          <div className="card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
            <KeyRow provider="anthropic" label="Anthropic" saved={!!info?.keys.anthropic} onSaved={refresh} />
            <KeyRow provider="openai" label="OpenAI" saved={!!info?.keys.openai} onSaved={refresh} />
            <div className="meta" style={{ display: "flex", alignItems: "center", gap: 8 }}><Shield size={14} />{typeof window !== "undefined" && window.flint ? "Stored encrypted with your Windows account." : "Browser development mode: keys stay in memory until the app restarts."}</div>
          </div>
        </section>

        <section style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 860 }}>
          <h2 className="serif" style={{ margin: 0, fontSize: 20 }}>New sessions start in</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 12 }}>
            {MODES.map((m) => (
              <button key={m.id} type="button" className="card" aria-pressed={prefs.mode === m.id} onClick={() => set({ mode: m.id })} style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8, textAlign: "left", cursor: "pointer", color: "var(--t1)", borderColor: prefs.mode === m.id ? "var(--spark-line)" : undefined, background: prefs.mode === m.id ? "var(--spark-wash)" : undefined }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{m.label}</span>
                <span style={{ fontSize: 13, lineHeight: 1.5, color: "var(--t2)" }}>{m.hint}</span>
              </button>
            ))}
          </div>
        </section>

        <section style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 860 }}>
          <h2 className="serif" style={{ margin: 0, fontSize: 20 }}>Appearance</h2>
          <div className="seg" style={{ alignSelf: "flex-start" }} role="group" aria-label="Theme">
            {(["dark", "light"] as const).map((t) => <button key={t} type="button" className={prefs.theme === t ? "on" : ""} onClick={() => set({ theme: t })} style={{ textTransform: "capitalize" }}>{t}</button>)}
          </div>
        </section>
      </div>
    </main>
  );
}
