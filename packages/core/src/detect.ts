import { spawn } from "node:child_process";
import { ApprovalBroker } from "./approvals";
import { createClaudeCodeBackend } from "./claude-code";
import type { AgentBackend, FlintEvent } from "./events";
import { createOpenCodeBackend } from "./opencode";
import { killTree, needsShell } from "./proc";

export type CliId = "claude-code" | "opencode" | "codex" | "gemini";
export type DetectedCli = { id: CliId; label: string; command: string; found: boolean; version?: string; hasAdapter: boolean };

const CLIS: Array<Omit<DetectedCli, "found" | "version">> = [
  { id: "claude-code", label: "Claude Code", command: "claude", hasAdapter: true },
  { id: "opencode", label: "OpenCode", command: "opencode", hasAdapter: true },
  { id: "codex", label: "Codex CLI", command: "codex", hasAdapter: false },
  { id: "gemini", label: "Gemini CLI", command: "gemini", hasAdapter: false },
];

function versionOf(command: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    // The command comes from the fixed list above, never from user input, so running it through a shell is safe.
    const child = spawn(command, ["--version"], { shell: needsShell, windowsHide: true });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    const timer = setTimeout(() => {
      killTree(child.pid);
      resolve(undefined);
    }, 8000);
    child.on("error", () => {
      clearTimeout(timer);
      resolve(undefined);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve(code === 0 ? out.match(/\d+\.\d+\.\d+\S*/)?.[0] : undefined);
    });
  });
}

/** Free check: is each CLI installed, and which version. Never reads a login file and sends no prompt. */
export async function detectClis(): Promise<DetectedCli[]> {
  return Promise.all(CLIS.map(async (c) => {
    const version = await versionOf(c.command);
    return { ...c, found: version !== undefined, version };
  }));
}

export type TestResult = { ok: boolean; message: string; ms: number };

/** Paid check: sends one tiny prompt through the real adapter and reports what happened. Only runs when the user asks. */
export async function testBackend(backend: AgentBackend, workspace: string): Promise<TestResult> {
  const started = Date.now();
  let reply = "";
  let error: string | undefined;
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 90_000);
  try {
    for await (const e of backend.run({ prompt: "Reply with the single word: ok", workspace, mode: "ask", signal: timeout.signal }, new ApprovalBroker()) as AsyncIterable<FlintEvent>) {
      if (e.type === "text_delta") reply += e.text;
      if (e.type === "error") error = e.message;
    }
  } finally {
    clearTimeout(timer);
    await backend.dispose?.();
  }
  const ms = Date.now() - started;
  if (timeout.signal.aborted) return { ok: false, message: "Timed out after 90 seconds.", ms };
  if (error) return { ok: false, message: error, ms };
  return reply.trim() ? { ok: true, message: `Answered in ${(ms / 1000).toFixed(1)}s.`, ms } : { ok: false, message: "No reply received.", ms };
}

export function backendFor(id: CliId, opts: { opencodeModel?: { providerID: string; modelID: string } } = {}): AgentBackend {
  if (id === "claude-code") return createClaudeCodeBackend();
  if (id === "opencode") return createOpenCodeBackend({ model: opts.opencodeModel });
  throw new Error(`No adapter for ${id} yet.`);
}
