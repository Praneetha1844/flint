"use client";
import NumberFlow from "@number-flow/react";
import type { PermissionMode } from "@flint/core";
import { ArrowUp, Square } from "lucide-react";
import { useState } from "react";

export const MODES: Array<{ id: PermissionMode; label: string; hint: string }> = [
  { id: "ask", label: "Ask", hint: "Edits and commands wait for you" },
  { id: "auto-edit", label: "Auto-edit", hint: "Edits run on their own, commands still ask" },
  { id: "auto", label: "Auto", hint: "Everything runs on its own. The deny-list still applies" },
];

export function ModeSeg({ mode, onChange }: { mode: PermissionMode; onChange: (m: PermissionMode) => void }) {
  return (
    <div className="seg" role="group" aria-label="Permission mode">
      {MODES.map((m) => (
        <button key={m.id} type="button" className={mode === m.id ? "on" : ""} aria-pressed={mode === m.id} title={m.hint} onClick={() => onChange(m.id)}>{m.label}</button>
      ))}
    </div>
  );
}

export function Composer({ running, disabled, placeholder, who, mode, onMode, usage, onSend, onStop }: {
  running: boolean;
  disabled?: boolean;
  placeholder: string;
  who: string;
  mode: PermissionMode;
  onMode: (m: PermissionMode) => void;
  usage: { input: number; output: number; cost: number };
  onSend: (text: string) => void;
  onStop: () => void;
}) {
  const [text, setText] = useState("");
  const send = () => {
    if (!text.trim() || running || disabled) return;
    onSend(text.trim());
    setText("");
  };
  const tokens = usage.input + usage.output;
  return (
    <div className="card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 12, opacity: disabled ? 0.6 : 1 }}>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send();
          }
        }}
        rows={2}
        disabled={disabled}
        placeholder={placeholder}
        aria-label="Message"
        style={{ width: "100%", border: 0, outline: 0, resize: "none", background: "transparent", color: "var(--t1)", font: "400 14px/1.5 var(--sans)" }}
      />
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span className="chip"><span className={`dot ${running ? "run" : "ok"}`} />{who}</span>
        <ModeSeg mode={mode} onChange={onMode} />
        <span className="meta mono" style={{ marginLeft: 6, display: "inline-flex", gap: 4 }} title="Tokens used so far in this session">
          <NumberFlow value={tokens} format={{ notation: "compact", maximumFractionDigits: 1 }} /> tokens
          {usage.cost > 0 && <>· $<NumberFlow value={usage.cost} format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} /></>}
        </span>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
          {!running && <span className="kbd">Enter to send</span>}
          {running ? (
            <button type="button" className="btn btn-danger" aria-label="Stop the run" onClick={onStop} style={{ width: 36, padding: 0 }}><Square size={13} fill="currentColor" /></button>
          ) : (
            <button type="button" className="btn btn-spark" aria-label="Send" onClick={send} disabled={!text.trim() || disabled} style={{ width: 36, padding: 0 }}><ArrowUp size={16} /></button>
          )}
        </div>
      </div>
    </div>
  );
}
