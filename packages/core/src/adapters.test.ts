import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ClaudeMapper, gateName } from "./claude-code";
import { denyReason } from "./permissions";
import type { FlintEvent } from "./events";
import { OpenCodeMapper } from "./opencode";

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "..", "test-fixtures", name), "utf8").trim().split("\n").map((l) => JSON.parse(l));

describe("ClaudeMapper on a recorded Claude Code run", () => {
  const mapper = new ClaudeMapper();
  const events: FlintEvent[] = fixture("claude-run.jsonl").flatMap((raw) => mapper.map(raw));
  const types = events.map((e) => e.type);

  it("captures the session id for --resume", () => {
    expect(mapper.sessionId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("streams text, emits each tool call once, and pairs it with its result", () => {
    expect(types).toContain("text_delta");
    const calls = events.filter((e) => e.type === "tool_call");
    expect(new Set(calls.map((c) => (c as { id: string }).id)).size).toBe(calls.length);
    expect(calls.map((c) => (c as { name: string }).name)).toEqual(["Read", "Write"]);
    const results = events.filter((e) => e.type === "tool_result");
    expect(results).toHaveLength(2);
    expect(results[1]).toMatchObject({ isError: true }); // the Write was denied in that recording
  });

  it("ends with usage then done/complete, and the cost comes through", () => {
    expect(events.at(-1)).toEqual({ type: "done", reason: "complete" });
    expect(events.at(-2)).toMatchObject({ type: "usage", outputTokens: expect.any(Number), costUsd: expect.any(Number) });
  });
});

describe("ClaudeMapper edge cases", () => {
  it("maps TodoWrite to a todo_update and reports a failed result as error then done", () => {
    const m = new ClaudeMapper();
    const todo = m.map({ type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "TodoWrite", input: { todos: [{ content: "a", status: "completed" }, { content: "b", status: "in_progress" }, { content: "c", status: "pending" }] } }] } });
    expect(todo.at(-1)).toEqual({ type: "todo_update", todos: [{ content: "a", status: "done" }, { content: "b", status: "in_progress" }, { content: "c", status: "pending" }] });
    const bad = m.map({ type: "result", subtype: "error_during_execution", is_error: true, result: "boom", usage: {} });
    expect(bad.map((e) => e.type)).toEqual(["usage", "error", "done"]);
    expect(bad.at(-1)).toEqual({ type: "done", reason: "error" });
  });

  it("flattens array tool_result content to text", () => {
    const out = new ClaudeMapper().map({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "x", content: [{ type: "text", text: "a" }, { type: "text", text: "b" }] }] } });
    expect(out).toEqual([{ type: "tool_result", id: "x", output: "ab" }]);
  });
});

describe("Claude Code tool names reach Flint's permission rules", () => {
  it("treats Bash and the Windows PowerShell tool as shell commands, so the deny-list applies to both", () => {
    expect(gateName("Bash")).toBe("bash");
    expect(gateName("PowerShell")).toBe("bash");
    expect(denyReason(gateName("PowerShell"), { command: "git push --force" })).toBe("force push");
  });
  it("maps writes and edits, and treats reads as read-only", () => {
    expect(gateName("Write")).toBe("write_file");
    expect(gateName("MultiEdit")).toBe("edit_file");
    expect(gateName("Grep")).toBe("read_file");
    expect(gateName("WebFetch")).toBe("WebFetch");
  });
});

describe("Claude Code permission request fixture", () => {
  it("has the shape the adapter answers", () => {
    const [req] = fixture("claude-control.jsonl");
    expect(req.request).toMatchObject({ subtype: "can_use_tool", tool_name: "Write", input: { file_path: expect.any(String), content: expect.any(String) } });
    expect(typeof req.request_id).toBe("string");
  });
});

describe("OpenCodeMapper on a recorded OpenCode run", () => {
  const mapper = new OpenCodeMapper();
  const events: FlintEvent[] = [];
  const asked: unknown[] = [];
  for (const e of fixture("opencode-run.jsonl")) {
    if (e.type === "permission.asked") asked.push(e.properties);
    events.push(...mapper.map(e.type, e.properties));
  }

  it("ignores the user's own message and streams only the assistant's text", () => {
    const text = events.filter((e) => e.type === "text_delta").map((e) => (e as { text: string }).text).join("");
    expect(text.length).toBeGreaterThan(0);
    expect(text).not.toContain("Read hello.txt, then create upper.txt"); // that is the prompt, not the reply
  });

  it("emits one tool_call and one tool_result per tool, in order", () => {
    const calls = events.filter((e) => e.type === "tool_call");
    const results = events.filter((e) => e.type === "tool_result");
    expect(calls.length).toBeGreaterThanOrEqual(2);
    expect(results).toHaveLength(calls.length);
    expect(new Set(calls.map((c) => (c as { id: string }).id)).size).toBe(calls.length);
  });

  it("reports usage per step and finishes exactly once when the session goes idle", () => {
    expect(events.filter((e) => e.type === "usage").length).toBeGreaterThan(0);
    expect(events.filter((e) => e.type === "done")).toEqual([{ type: "done", reason: "complete" }]);
  });

  it("recorded exactly one edit permission request", () => {
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ permission: "edit", metadata: { filepath: expect.any(String) } });
  });
});

describe("OpenCodeMapper edge cases", () => {
  it("does not finish on an idle that arrives before the session was ever busy", () => {
    expect(new OpenCodeMapper().map("session.status", { status: { type: "idle" } })).toEqual([]);
  });

  it("turns a session error into error then done/error", () => {
    const m = new OpenCodeMapper();
    m.map("session.status", { status: { type: "busy" } });
    expect(m.map("session.error", { error: { name: "APIError", data: { message: "invalid x-api-key", isRetryable: false } } })).toEqual([
      { type: "error", message: "invalid x-api-key", retryable: false },
    ]);
    expect(m.map("session.status", { status: { type: "idle" } })).toEqual([{ type: "done", reason: "error" }]);
  });
});
