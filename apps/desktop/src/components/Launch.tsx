"use client";
import { ArrowUp, FolderOpen } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { api, type BackendChoice } from "@/lib/api";
import { baseName, usePickFolder, usePoll, usePrefs } from "@/lib/prefs";
import { ModeSeg } from "./Composer";
import { Mark } from "./Mark";
import { ProviderCards, providerRows } from "./ProviderCards";

const IDEAS = ["Explain this codebase", "Find and fix failing tests", "Add a feature from a description"];

export function Launch() {
  const router = useRouter();
  const { prefs, set } = usePrefs();
  const pick = usePickFolder();
  const [info] = usePoll(api.providers, 0);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);

  const { rows } = providerRows(info);
  const usable = rows.filter((r) => r.present);
  const choice: BackendChoice | undefined = (usable.find((r) => r.choice === prefs.choice) ?? usable[0])?.choice;

  const start = async (text = prompt) => {
    if (!text.trim()) return toast.message("Describe a task first.");
    if (!prefs.workspace) {
      toast.message("Choose a project folder first.");
      await pick();
      return;
    }
    setBusy(true);
    try {
      // Detection takes about a second; if the user was faster than that, wait for it instead of failing.
      const ready = providerRows(info ?? (await api.providers())).rows.filter((r) => r.present);
      const chosen = (ready.find((r) => r.choice === prefs.choice) ?? ready[0])?.choice;
      if (!chosen) throw new Error("No agent is available yet. Install Claude Code or OpenCode, or add an API key in Settings.");
      const { id } = await api.createSession({ choice: chosen, workspace: prefs.workspace, mode: prefs.mode, prompt: text, opencodeModel: prefs.opencodeModel || undefined });
      router.push(`/s/${id}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <main className="main scroll" style={{ padding: "64px 48px 40px", alignItems: "center", gap: 28 }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, textAlign: "center" }}>
        <Mark size={52} />
        <h1 className="serif" style={{ margin: 0, fontSize: 40, lineHeight: 1.05, letterSpacing: "-0.025em" }}>What should we build?</h1>
        <p style={{ margin: 0, maxWidth: 560, fontSize: 15, lineHeight: 1.6, color: "var(--t2)" }}>
          {info ? (usable.length ? `Flint found ${usable.length} agent${usable.length === 1 ? "" : "s"} ready to use. Pick a folder, describe the task, and it starts.` : "No agent is set up yet. Install Claude Code or OpenCode, or add an API key in Settings.") : "Looking for coding agents on this machine…"}
        </p>
      </div>

      <div className="card" style={{ width: 720, maxWidth: "100%", padding: "14px 16px", display: "flex", flexDirection: "column", gap: 14, borderColor: "var(--line)" }}>
        <textarea
          autoFocus
          value={prompt}
          rows={3}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void start(); } }}
          placeholder={prefs.workspace ? `Describe a task for ${baseName(prefs.workspace)}` : "Describe a task"}
          aria-label="Task"
          style={{ width: "100%", border: 0, outline: 0, resize: "none", background: "transparent", color: "var(--t1)", font: "400 15px/1.55 var(--sans)" }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="chip" onClick={pick} title="Choose the project folder"><FolderOpen size={13} />{prefs.workspace ? baseName(prefs.workspace) : "Choose folder"}</button>
          <select className="chip" aria-label="Agent" value={choice ?? ""} onChange={(e) => set({ choice: e.target.value as BackendChoice })} disabled={!usable.length} style={{ appearance: "none", paddingRight: 12 }}>
            {usable.length === 0 && <option value="">No agent available</option>}
            {usable.map((r) => <option key={r.choice} value={r.choice}>{r.label}</option>)}
          </select>
          <ModeSeg mode={prefs.mode} onChange={(m) => set({ mode: m })} />
          <button type="button" className="btn btn-spark" style={{ marginLeft: "auto" }} disabled={busy || !prompt.trim()} onClick={() => void start()}>
            {busy ? "Starting…" : "Start"} <ArrowUp size={14} />
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
        {IDEAS.map((i) => <button key={i} type="button" className="chip" onClick={() => setPrompt(i)}>{i}</button>)}
      </div>

      <section style={{ width: 960, maxWidth: "100%", marginTop: 8, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
          <span className="label">Found on this machine</span>
          <span className="meta">Flint runs these CLIs as they are and never reads their login files. Testing sends one short prompt.</span>
        </div>
        <ProviderCards info={info} compact />
      </section>
    </main>
  );
}
