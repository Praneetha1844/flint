import type { DetectedCli, PermissionMode } from "@flint/core";
import type { BackendChoice, SessionSummary } from "@/server/registry";

export type { BackendChoice, SessionSummary };
export type ProvidersInfo = { clis: DetectedCli[]; keys: { anthropic: boolean; openai: boolean } };
export type TestResult = { ok: boolean; message: string; ms: number };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
  return body as T;
}

const post = <T,>(url: string, body: unknown) => request<T>(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const api = {
  providers: () => request<ProvidersInfo>("/api/providers"),
  testProvider: (choice: BackendChoice, opencodeModel?: string) => post<TestResult>("/api/providers/test", { choice, opencodeModel }),
  sessions: () => request<SessionSummary[]>("/api/sessions"),
  createSession: (b: { choice: BackendChoice; workspace: string; mode: PermissionMode; prompt: string; opencodeModel?: string }) => post<{ id: string }>("/api/sessions", b),
  message: (id: string, prompt: string, mode: PermissionMode) => post<{ ok: true }>(`/api/sessions/${id}/message`, { prompt, mode }),
  approve: (id: string, approvalId: string, decision: "once" | "always" | "deny") => post<{ ok: boolean }>(`/api/sessions/${id}/approve`, { id: approvalId, decision }),
  abort: (id: string) => post<{ ok: true }>(`/api/sessions/${id}/abort`, {}),
  log: (id: string) => request<Array<import("@flint/core").FlintEvent & { ts: number }>>(`/api/sessions/${id}/log`),
  changes: (id: string) => request<{ isGit: boolean; files: import("@/server/changes").FileChange[] }>(`/api/sessions/${id}/changes`),
  saveKey: (provider: "anthropic" | "openai", key: string) => post<{ ok: true }>("/api/settings/keys", { provider, key }),
};

/** Present only inside the desktop window; the preload script exposes it. */
export type FlintBridge = {
  pickFolder: () => Promise<string | null>;
  saveKey: (provider: "anthropic" | "openai", key: string) => Promise<boolean>;
};
declare global {
  interface Window {
    flint?: FlintBridge;
  }
}
