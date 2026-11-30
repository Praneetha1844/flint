import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { MockLanguageModelV4, convertArrayToReadableStream } from "ai/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ApprovalBroker } from "./approvals";
import type { FlintEvent } from "./events";
import { createNativeBackend } from "./native";
import { readEvents, runSession, sessionLogPath } from "./session";

let root: string;
beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), "flint-native-")));
});
afterAll(() => rm(root, { recursive: true, force: true }));

const usage = {
  inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 7, text: 7, reasoning: 0 },
};

/** One scripted model turn: either a tool call or a text reply. */
const toolTurn = (toolName: string, input: object) => ({
  stream: convertArrayToReadableStream<any>([
    { type: "stream-start", warnings: [] },
    { type: "tool-call", toolCallId: "call-1", toolName, input: JSON.stringify(input) },
    { type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage },
  ]),
});
const textTurn = (text: string) => ({
  stream: convertArrayToReadableStream<any>([
    { type: "stream-start", warnings: [] },
    { type: "text-start", id: "t1" },
    { type: "text-delta", id: "t1", delta: text },
    { type: "text-end", id: "t1" },
    { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage },
  ]),
});

async function collect(it: AsyncIterable<FlintEvent>, onEvent?: (e: FlintEvent) => void) {
  const out: FlintEvent[] = [];
  for await (const e of it) {
    out.push(e);
    onEvent?.(e);
  }
  return out;
}

describe("native backend", () => {
  it("pauses for approval, writes the file once approved, and finishes", async () => {
    const model = new MockLanguageModelV4({ doStream: [toolTurn("write_file", { path: "hello.txt", content: "hi" }), textTurn("Done.")] as never });
    const broker = new ApprovalBroker();
    const events = await collect(createNativeBackend({ model }).run({ prompt: "make hello.txt", workspace: root, mode: "ask" }, broker), (e) => {
      if (e.type === "approval_request") broker.resolve(e.id, "once");
    });

    expect(events.map((e) => e.type)).toEqual(
      expect.arrayContaining(["approval_request", "approval_response", "tool_call", "tool_result", "text_delta", "usage", "done"]),
    );
    const result = events.find((e) => e.type === "tool_result");
    expect(result).toMatchObject({ output: "Wrote 2 bytes to hello.txt" });
    expect(result).not.toHaveProperty("isError");
    expect(events.at(-1)).toEqual({ type: "done", reason: "complete" });
    expect(await readFile(path.join(root, "hello.txt"), "utf8")).toBe("hi");
  });

  it("does not write the file when the user denies, and tells the model", async () => {
    const model = new MockLanguageModelV4({ doStream: [toolTurn("write_file", { path: "nope.txt", content: "x" }), textTurn("Understood.")] as never });
    const broker = new ApprovalBroker();
    const events = await collect(createNativeBackend({ model }).run({ prompt: "make nope.txt", workspace: root, mode: "ask" }, broker), (e) => {
      if (e.type === "approval_request") broker.resolve(e.id, "deny");
    });

    expect(existsSync(path.join(root, "nope.txt"))).toBe(false);
    expect(events.find((e) => e.type === "tool_result")).toMatchObject({ isError: true, output: expect.stringMatching(/denied/) });
    expect(events.at(-1)).toEqual({ type: "done", reason: "complete" });
  });

  it("runs without asking in auto mode but still blocks the deny-list", async () => {
    const model = new MockLanguageModelV4({ doStream: [toolTurn("bash", { command: "git push --force" }), textTurn("Blocked, ok.")] as never });
    const events = await collect(createNativeBackend({ model }).run({ prompt: "push", workspace: root, mode: "auto" }, new ApprovalBroker()));

    expect(events.some((e) => e.type === "approval_request")).toBe(false);
    expect(events).toContainEqual(expect.objectContaining({ type: "blocked", reason: "force push" }));
    expect(events.find((e) => e.type === "tool_result")).toMatchObject({ isError: true });
  });

  it("reports a model failure as an error event and ends with done/error", async () => {
    const model = new MockLanguageModelV4({
      doStream: (async () => {
        throw new Error("401 invalid x-api-key");
      }) as never,
    });
    const events = await collect(createNativeBackend({ model }).run({ prompt: "hi", workspace: root, mode: "ask" }, new ApprovalBroker()));

    expect(events).toContainEqual(expect.objectContaining({ type: "error", message: expect.stringContaining("401") }));
    expect(events.at(-1)).toEqual({ type: "done", reason: "error" });
  });
});

describe("runSession", () => {
  it("writes every event to a replayable JSONL log, starting with session_start", async () => {
    const model = new MockLanguageModelV4({ doStream: [textTurn("hello")] as never });
    const logDir = path.join(root, "logs");
    const seen = await collect(runSession({ backend: createNativeBackend({ model }), input: { prompt: "hi", workspace: root, mode: "ask" }, broker: new ApprovalBroker(), logDir, sessionId: "s1" }));

    const logged = await readEvents(sessionLogPath(logDir, "s1"));
    expect(logged[0]).toMatchObject({ type: "session_start", sessionId: "s1", backend: "flint-native" });
    expect(logged[1]).toEqual(expect.objectContaining({ type: "user_message", text: "hi" }));
    expect(logged.map(({ ts, ...e }) => e)).toEqual(seen);
    expect(logged.every((e) => typeof e.ts === "number")).toBe(true);
  });
});
