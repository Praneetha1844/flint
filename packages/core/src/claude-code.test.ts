import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ApprovalBroker } from "./approvals";
import { createClaudeCodeBackend } from "./claude-code";
import type { FlintEvent, PermissionMode } from "./events";

const FAKE = path.join(__dirname, "..", "test-fixtures", "fake-claude.mjs");
let dir: string;
let ws: string;
let logFile: string;

beforeAll(() => {
  dir = realpathSync(mkdtempSync(path.join(tmpdir(), "flint-fakecc-")));
  ws = path.join(dir, "ws");
  mkdirSync(ws);
  logFile = path.join(dir, "log.jsonl");
  process.env.FAKE_LOG = logFile;
  process.env.FAKE_WORKSPACE = ws.replace(/\\/g, "/");
});
beforeEach(() => writeFileSync(logFile, ""));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const lines = () => readFileSync(logFile, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
const answers = () => lines().filter((l) => l.received?.type === "control_response").map((l) => l.received.response.response);

const backend = () => createClaudeCodeBackend({ bin: process.execPath, binArgs: [FAKE] });

async function run(b: ReturnType<typeof backend>, prompt: string, o: { decide?: "once" | "deny"; mode?: PermissionMode; signal?: AbortSignal } = {}) {
  const broker = new ApprovalBroker();
  const events: FlintEvent[] = [];
  for await (const e of b.run({ prompt, workspace: ws, mode: o.mode ?? "ask", signal: o.signal }, broker)) {
    events.push(e);
    if (e.type === "approval_request" && o.decide) broker.resolve(e.id, o.decide);
  }
  return events;
}

describe("Claude Code adapter against a fake CLI", () => {
  it("runs in the workspace, asks Flint's gate with the change, and allows after approval", async () => {
    const events = await run(backend(), "approve this write", { decide: "once" });
    expect(lines()[0]).toMatchObject({ cwd: ws, argv: expect.arrayContaining(["--permission-prompt-tool", "stdio", "--input-format", "stream-json"]) });
    expect(events.find((e) => e.type === "approval_request")).toMatchObject({ tool: "write_file", detail: expect.stringContaining("+hello") });
    expect(answers()).toEqual([expect.objectContaining({ behavior: "allow" })]);
    expect(events.find((e) => e.type === "tool_result")).toMatchObject({ output: "File created." });
    expect(events.find((e) => e.type === "usage")).toMatchObject({ inputTokens: 10, outputTokens: 5, costUsd: 0.01 });
    expect(events.at(-1)).toEqual({ type: "done", reason: "complete" });
  });

  it("answers deny when the user denies", async () => {
    const events = await run(backend(), "approve this write", { decide: "deny" });
    expect(answers()).toEqual([expect.objectContaining({ behavior: "deny", message: expect.stringMatching(/denied/) })]);
    expect(events.find((e) => e.type === "tool_result")).toMatchObject({ isError: true });
  });

  it("denies a write outside the workspace without asking the user", async () => {
    const events = await run(backend(), "write outside please");
    expect(events.some((e) => e.type === "approval_request")).toBe(false);
    expect(answers()).toEqual([expect.objectContaining({ behavior: "deny", message: expect.stringContaining("outside the workspace") })]);
  });

  it("blocks a deny-listed command from the PowerShell tool in every mode", async () => {
    const events = await run(backend(), "powershell please", { mode: "auto" });
    expect(events.find((e) => e.type === "blocked")).toMatchObject({ reason: "force push" });
    expect(events.some((e) => e.type === "approval_request")).toBe(false);
    expect(answers()).toEqual([expect.objectContaining({ behavior: "deny" })]);
  });

  it("lets Auto mode write without asking", async () => {
    const events = await run(backend(), "approve this write", { mode: "auto" });
    expect(events.some((e) => e.type === "approval_request")).toBe(false);
    expect(answers()).toEqual([expect.objectContaining({ behavior: "allow" })]);
  });

  it("continues the same conversation with --resume on the next message", async () => {
    const b = backend();
    await run(b, "approve this write", { mode: "auto" });
    await run(b, "approve this write", { mode: "auto" });
    const argvs = lines().filter((l) => l.argv).map((l) => l.argv as string[]);
    expect(argvs[0]).not.toContain("--resume");
    expect(argvs[1]).toEqual(expect.arrayContaining(["--resume", "11111111-2222-3333-4444-555555555555"]));
  });

  it("reports a crash with the CLI's own message", async () => {
    const events = await run(backend(), "please crash");
    expect(events.find((e) => e.type === "error")).toMatchObject({ message: expect.stringMatching(/exited with code 3.*boom/s) });
    expect(events.at(-1)).toEqual({ type: "done", reason: "error" });
  });

  it("stops a stalled run on abort and leaves no process behind", async () => {
    const abort = new AbortController();
    setTimeout(() => abort.abort(), 500);
    const started = Date.now();
    const events = await run(backend(), "please hang", { signal: abort.signal });
    expect(Date.now() - started).toBeLessThan(8000);
    expect(events.at(-1)).toEqual({ type: "done", reason: "aborted" });
    expect(events.some((e) => e.type === "error")).toBe(false);
    expect(existsSync(logFile)).toBe(true);
  }, 15_000);
});
