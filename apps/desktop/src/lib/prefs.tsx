"use client";
import type { PermissionMode } from "@flint/core";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { BackendChoice } from "./api";

export type Prefs = { workspace: string; mode: PermissionMode; choice: BackendChoice | ""; opencodeModel: string; theme: "dark" | "light" };
const KEY = "flint.prefs";
const defaults: Prefs = { workspace: "", mode: "ask", choice: "", opencodeModel: "", theme: "dark" };

const Ctx = createContext<{ prefs: Prefs; set: (p: Partial<Prefs>) => void; ready: boolean }>({ prefs: defaults, set: () => {}, ready: false });
export const usePrefs = () => useContext(Ctx);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState(defaults);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setPrefs({ ...defaults, ...JSON.parse(raw) });
    } catch {
      // private mode or corrupt value: fall back to defaults
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.theme = prefs.theme;
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
      // storage unavailable; preferences just will not persist
    }
  }, [prefs, ready]);

  const set = useCallback((p: Partial<Prefs>) => setPrefs((cur) => ({ ...cur, ...p })), []);
  const value = useMemo(() => ({ prefs, set, ready }), [prefs, set, ready]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Fetches now, then every `ms` (0 = once). Returns the latest data and a manual refresh. */
export function usePoll<T>(fn: () => Promise<T>, ms: number): [T | undefined, () => void] {
  const [data, setData] = useState<T>();
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const refresh = useCallback(() => void fnRef.current().then(setData, () => {}), []);
  useEffect(() => {
    refresh();
    if (!ms) return;
    const t = setInterval(refresh, ms);
    return () => clearInterval(t);
  }, [ms, refresh]);
  return [data, refresh];
}

/** Opens the native folder dialog in the desktop app. In a plain browser (development) it asks for a path. */
export function usePickFolder() {
  const { set } = usePrefs();
  return useCallback(async () => {
    const picked = window.flint ? await window.flint.pickFolder() : window.prompt("Project folder (full path)");
    if (picked) set({ workspace: picked });
    return picked;
  }, [set]);
}

export const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p;

export const BACKEND_LABEL: Record<string, string> = {
  "claude-code": "Claude Code",
  opencode: "OpenCode",
  "flint-anthropic": "Flint · Anthropic",
  "flint-openai": "Flint · OpenAI",
  "native-anthropic": "Flint · Anthropic",
  "native-openai": "Flint · OpenAI",
};
