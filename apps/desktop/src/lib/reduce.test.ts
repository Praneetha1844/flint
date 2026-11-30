import type { FlintEvent } from "@flint/core";
import { describe, expect, it } from "vitest";
import { isDestructive, pendingApprovals, reduceAll } from "./reduce";

const run = (events: Array<FlintEvent & { ts?: number }>) => reduceAll(events);

describe("reduce", () => {
  it("joins streamed text into one agent block and keeps separate blocks apart", () => {
    const s = run([
      { type: "user_message", text: "hi" },
      { type: "text_delta", text: "Hel" },
      { type: "text_delta", text: "lo" },
      { type: "tool_call", id: "t", name: "read_file", input: {} },
      { type: "text_delta", text: "Done" },
    ]);
    expect(s.blocks.map((b) => b.kind)).toEqual(["user", "agent", "tool", "agent"]);
    expect(s.blocks[1]).toMatchObject({ text: "Hello" });
  });

  it("pairs a tool result with its call, with a duration from timestamps", () => {
    const s = run([
      { type: "tool_call", id: "t", name: "bash", input: { command: "ls" }, ts: 1000 },
      { type: "tool_result", id: "t", output: "a b", ts: 1850 },
    ]);
    expect(s.blocks[0]).toMatchObject({ kind: "tool", status: "done", output: "a b", ms: 850 });
  });

  it("marks a failed tool as error", () => {
    const s = run([
      { type: "tool_call", id: "t", name: "bash", input: {} },
      { type: "tool_result", id: "t", output: "nope", isError: true },
    ]);
    expect(s.blocks[0]).toMatchObject({ status: "error", isError: true });
  });

  it("tracks pending approvals until they are answered", () => {
    const asked = run([{ type: "approval_request", id: "a", tool: "bash", summary: "npm test" }]);
    expect(pendingApprovals(asked)).toHaveLength(1);
    const answered = run([
      { type: "approval_request", id: "a", tool: "bash", summary: "npm test" },
      { type: "approval_response", id: "a", decision: "once" },
    ]);
    expect(pendingApprovals(answered)).toHaveLength(0);
    expect(answered.blocks[0]).toMatchObject({ decision: "once" });
  });

  it("keeps a single plan block and updates it in place", () => {
    const s = run([
      { type: "todo_update", todos: [{ content: "a", status: "pending" }] },
      { type: "text_delta", text: "x" },
      { type: "todo_update", todos: [{ content: "a", status: "done" }] },
    ]);
    expect(s.blocks.filter((b) => b.kind === "todos")).toHaveLength(1);
    expect(s.blocks[0]).toMatchObject({ todos: [{ status: "done" }] });
  });

  it("sums usage increments and tracks running state across turns", () => {
    const s = run([
      { type: "user_message", text: "a" },
      { type: "usage", inputTokens: 10, outputTokens: 2, costUsd: 0.5 },
      { type: "usage", inputTokens: 5, outputTokens: 1 },
      { type: "done", reason: "complete" },
    ]);
    expect(s.usage).toEqual({ input: 15, output: 3, cost: 0.5 });
    expect(s.running).toBe(false);
    expect(run([{ type: "user_message", text: "a" }]).running).toBe(true);
    expect(run([{ type: "user_message", text: "a" }, { type: "done", reason: "error" }, { type: "user_message", text: "b" }]).running).toBe(true);
  });
});

describe("isDestructive", () => {
  it.each(["rm -rf node_modules .next", "Remove-Item -Recurse build", "git reset --hard HEAD~1", "git clean -fd", "del *.log"])("flags %s", (c) => {
    expect(isDestructive("bash", c)).toBe(true);
  });
  it.each(["npm test", "git status", "ls -la", "echo remove"])("lets %s through with a normal click", (c) => {
    expect(isDestructive("bash", c)).toBe(false);
  });
  it("only applies to shell commands", () => {
    expect(isDestructive("edit_file", "rm -rf x")).toBe(false);
  });
});

describe("compaction note", () => {
  it("adds a note to the timeline when the loop compacts", () => {
    const s = run([{ type: "compacted", summarizedMessages: 12, tokensBefore: 170000 }]);
    expect(s.blocks[0]).toMatchObject({ kind: "note", text: expect.stringContaining("12 earlier messages") });
  });
});

describe("approvals are folded into their tool call", () => {
  const events: Array<FlintEvent & { ts?: number }> = [
    { type: "tool_call", id: "t1", name: "PowerShell", input: { command: "Get-ChildItem -Force" } },
    { type: "approval_request", id: "a1", tool: "bash", summary: "Get-ChildItem -Force" },
  ];

  it("keeps the approval card while it is pending", () => {
    const s = run(events);
    expect(s.blocks.map((b) => b.kind)).toEqual(["tool", "approval"]);
  });

  it("shows the command once after it is answered, as a mark on the tool call", () => {
    const s = run([...events, { type: "approval_response", id: "a1", decision: "once" }, { type: "tool_result", id: "t1", output: "ok" }]);
    expect(s.blocks.map((b) => b.kind)).toEqual(["tool"]);
    expect(s.blocks[0]).toMatchObject({ approval: "once", status: "done" });
  });

  it("records a denial on the tool call", () => {
    const s = run([...events, { type: "approval_response", id: "a1", decision: "deny" }, { type: "tool_result", id: "t1", output: "denied", isError: true }]);
    expect(s.blocks).toHaveLength(1);
    expect(s.blocks[0]).toMatchObject({ approval: "deny", status: "error" });
  });

  it("pairs each answer with its own call across several commands", () => {
    const three: Array<FlintEvent & { ts?: number }> = [];
    for (const n of ["1", "2", "3"]) {
      three.push({ type: "tool_call", id: `t${n}`, name: "Bash", input: { command: `cmd${n}` } }, { type: "approval_request", id: `a${n}`, tool: "bash", summary: `cmd${n}` });
      three.push({ type: "approval_response", id: `a${n}`, decision: n === "2" ? "deny" : "once" }, { type: "tool_result", id: `t${n}`, output: "x" });
      three.push({ type: "thinking", text: "next" });
    }
    const s = run(three);
    const tools = s.blocks.filter((b) => b.kind === "tool");
    expect(tools.map((b) => (b as { approval?: string }).approval)).toEqual(["once", "deny", "once"]);
    expect(s.blocks.some((b) => b.kind === "approval")).toBe(false);
  });

  it("keeps a short line when an approval has no tool call before it", () => {
    const s = run([{ type: "approval_request", id: "a1", tool: "bash", summary: "x" }, { type: "approval_response", id: "a1", decision: "once" }]);
    expect(s.blocks).toEqual([expect.objectContaining({ kind: "approval", decision: "once" })]);
  });
});
