import { chmodSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ApprovalBroker } from "./approvals";
import type { FlintEvent } from "./events";
import { createOpenCodeBackend } from "./opencode";

const FAKE = path.join(__dirname, "..", "test-fixtures", "fake-opencode.mjs");
let dir: string;
let ws: string;
let bin: string;
let logFile: string;

beforeAll(() => {
  dir = realpathSync(mkdtempSync(path.join(tmpdir(), "flint-fakeoc-")));
  ws = path.join(dir, "ws");
  logFile = path.join(dir, "requests.jsonl");
  process.env.FAKE_LOG = logFile;
  process.env.FAKE_WORKSPACE = ws.replace(/\\/g, "/");
  // The adapter runs `<bin> serve --port N ...`, so the stand-in is a small launcher that forwards to the fake server.
  if (process.platform === "win32") {
    bin = path.join(dir, "fake-opencode.cmd");
    writeFileSync(bin, `@echo off\r\nnode "${FAKE}" %*\r\n`);
  } else {
    bin = path.join(dir, "fake-opencode");
    writeFileSync(bin, `#!/bin/sh\nexec node "${FAKE}" "$@"\n`);
    chmodSync(bin, 0o755);
  }
  require("node:fs").mkdirSync(ws);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const requests = () => (existsSync(logFile) ? readFileSync(logFile, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

async function run(prompt: string, o: { decide?: "once" | "deny"; signal?: AbortSignal } = {}) {
  const backend = createOpenCodeBackend({ bin, abortGraceMs: 300 });
  const broker = new ApprovalBroker();
  const events: FlintEvent[] = [];
  try {
    for await (const e of backend.run({ prompt, workspace: ws, mode: "ask", signal: o.signal }, broker)) {
      events.push(e);
      if (e.type === "approval_request" && o.decide) broker.resolve(e.id, o.decide);
    }
  } finally {
    await backend.dispose?.();
  }
  return events;
}

describe("OpenCode adapter against a fake server", () => {
  it("asks Flint's gate, shows the change, and finishes after approval", async () => {
    const events = await run("approve this edit", { decide: "once" });
    const ask = events.find((e) => e.type === "approval_request");
    expect(ask).toMatchObject({ tool: "edit_file", summary: "Edit out.txt", detail: expect.stringContaining("+hello") });
    expect(events.find((e) => e.type === "tool_call")).toMatchObject({ name: "write" });
    expect(events.find((e) => e.type === "tool_result")).toMatchObject({ output: "Wrote file successfully." });
    expect(events.filter((e) => e.type === "text_delta").map((e) => (e as { text: string }).text).join("")).toBe("Done.");
    expect(events.find((e) => e.type === "usage")).toMatchObject({ inputTokens: 10, outputTokens: 5 });
    expect(events.at(-1)).toEqual({ type: "done", reason: "complete" });
    expect(requests().some((r) => r.path?.endsWith("/reply") && r.body?.reply === "once")).toBe(true);
  });

  it("sends every request with the workspace and the password, and none without", async () => {
    await run("approve this edit", { decide: "once" });
    const all = requests();
    expect(all.some((r) => r.unauthorized)).toBe(false);
    expect(all.filter((r) => r.directory).every((r) => r.directory === ws)).toBe(true);
  });

  it("rejects the request when the user denies, and the tool result is an error", async () => {
    const events = await run("approve this edit", { decide: "deny" });
    expect(requests().some((r) => r.path?.endsWith("/reply") && r.body?.reply === "reject")).toBe(true);
    expect(events.find((e) => e.type === "tool_result")).toMatchObject({ isError: true });
  });

  it("rejects an edit outside the workspace without ever asking the user", async () => {
    const events = await run("edit something outside");
    expect(events.some((e) => e.type === "approval_request")).toBe(false);
    expect(requests().filter((r) => r.path?.endsWith("/reply")).at(-1)?.body).toMatchObject({ reply: "reject", message: expect.stringContaining("outside the workspace") });
  });

  it("does not hang when the provider stalls and the run is aborted", async () => {
    const abort = new AbortController();
    setTimeout(() => abort.abort(), 400);
    const started = Date.now();
    const events = await run("please hang", { signal: abort.signal });
    expect(Date.now() - started).toBeLessThan(8000);
    expect(events.at(-1)).toEqual({ type: "done", reason: "aborted" });
    expect(events.some((e) => e.type === "error")).toBe(false); // an abort is not an error
  }, 15_000);
});
