import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  ApprovalBroker,
  createBackend,
  readEvents,
  runSession,
  sessionLogPath,
  type AgentBackend,
  type BackendChoice,
  type FlintEvent,
  type PermissionMode,
} from "@flint/core";

export type { BackendChoice };
export type SessionStatus = "running" | "waiting" | "done" | "error" | "interrupted";

export type Live = {
  id: string;
  choice: BackendChoice;
  workspace: string;
  mode: PermissionMode;
  backend: AgentBackend;
  broker: ApprovalBroker;
  events: FlintEvent[];
  listeners: Set<(e: FlintEvent) => void>;
  abort?: AbortController;
  running: boolean;
  first: boolean;
  idleTimer?: ReturnType<typeof setTimeout>;
};

type State = { sessions: Map<string, Live>; keys: { anthropic?: string; openai?: string } };
// Held on globalThis so a dev-server hot reload does not drop running sessions.
const g = globalThis as unknown as { __flint?: State };
export const state: State = (g.__flint ??= { sessions: new Map(), keys: {} });

export const dataDir = () => process.env.FLINT_DATA_DIR ?? path.join(os.homedir(), ".flint");
export const logDir = () => path.join(dataDir(), "sessions");

export function getKey(provider: "anthropic" | "openai"): string | undefined {
  return state.keys[provider] ?? process.env[provider === "anthropic" ? "ANTHROPIC_API_KEY" : "OPENAI_API_KEY"] ?? undefined;
}

export function makeBackend(choice: BackendChoice, o: { opencodeModel?: string; nativeModel?: string }): AgentBackend {
  const provider = choice === "native-anthropic" ? "anthropic" : choice === "native-openai" ? "openai" : undefined;
  return createBackend(choice, { ...o, apiKey: provider ? getKey(provider) : undefined });
}

const push = (live: Live, e: FlintEvent) => {
  live.events.push(e);
  for (const l of live.listeners) l(e);
};

/** How long a finished session keeps its agent process (for example an OpenCode server) before it is stopped. */
const IDLE_MS = Number(process.env.FLINT_IDLE_MS ?? 5 * 60_000);

export function startRun(live: Live, prompt: string): void {
  if (live.running) throw new Error("This session is already running.");
  clearTimeout(live.idleTimer);
  live.running = true;
  live.abort = new AbortController();
  const first = live.first;
  live.first = false;
  void (async () => {
    try {
      for await (const e of runSession({
        backend: live.backend,
        input: { prompt, workspace: live.workspace, mode: live.mode, signal: live.abort!.signal },
        broker: live.broker,
        logDir: logDir(),
        sessionId: live.id,
        first,
      })) push(live, e);
    } catch (err) {
      push(live, { type: "error", message: err instanceof Error ? err.message : String(err), retryable: false });
      push(live, { type: "done", reason: "error" });
    } finally {
      live.running = false;
      // The agent keeps its own conversation, so the next message simply starts the process again.
      live.idleTimer = setTimeout(() => void live.backend.dispose?.().catch(() => {}), IDLE_MS);
      live.idleTimer.unref?.();
    }
  })();
}

export function createLive(o: { choice: BackendChoice; workspace: string; mode: PermissionMode; backend: AgentBackend }): Live {
  const live: Live = {
    id: `s_${Date.now().toString(36)}${randomUUID().slice(0, 4)}`,
    choice: o.choice,
    workspace: o.workspace,
    mode: o.mode,
    backend: o.backend,
    broker: new ApprovalBroker(),
    events: [],
    listeners: new Set(),
    running: false,
    first: true,
  };
  state.sessions.set(live.id, live);
  return live;
}

export function statusOf(events: FlintEvent[], live?: Live): SessionStatus {
  const last = [...events].reverse().find((e) => e.type === "done");
  const answered = new Set(events.filter((e) => e.type === "approval_response").map((e) => (e as { id: string }).id));
  const waiting = events.some((e) => e.type === "approval_request" && !answered.has(e.id));
  if (live?.running) return waiting ? "waiting" : "running";
  if (last?.type === "done") return last.reason === "complete" ? "done" : "error";
  return "interrupted";
}

export type SessionSummary = {
  id: string;
  backend: string;
  workspace: string;
  title: string;
  startedAt: number;
  status: SessionStatus;
};

// shortcut: reads every log in full to build the list. Fine for hundreds of sessions; index the first line if it gets slow.
export async function listSessions(): Promise<SessionSummary[]> {
  if (!existsSync(logDir())) return [];
  const out: SessionSummary[] = [];
  for (const f of await readdir(logDir())) {
    if (!f.endsWith(".jsonl")) continue;
    const id = f.slice(0, -6);
    try {
      const events = (await readEvents(sessionLogPath(logDir(), id))) as Array<FlintEvent & { ts: number }>;
      const start = events.find((e) => e.type === "session_start");
      const first = events.find((e) => e.type === "user_message");
      if (start?.type !== "session_start") continue;
      out.push({
        id,
        backend: start.backend,
        workspace: start.workspace,
        title: first?.type === "user_message" ? first.text.replace(/\s+/g, " ").slice(0, 64) : "Untitled",
        startedAt: events[0]?.ts ?? 0,
        status: statusOf(events, state.sessions.get(id)),
      });
    } catch {
      // a half-written log is skipped, not fatal
    }
  }
  return out.sort((a, b) => b.startedAt - a.startedAt);
}

export async function loadLog(id: string): Promise<FlintEvent[]> {
  if (!/^s_[a-z0-9]+$/.test(id)) throw new Error("Bad session id");
  const file = sessionLogPath(logDir(), id);
  await readFile(file); // throws if missing
  return readEvents(file);
}
