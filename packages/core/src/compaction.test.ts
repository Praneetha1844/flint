import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ModelMessage } from "ai";
import { MockLanguageModelV4, convertArrayToReadableStream } from "ai/test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ApprovalBroker } from "./approvals";
import { splitForCompaction } from "./compaction";
import type { FlintEvent } from "./events";
import { createNativeBackend } from "./native";

const user = (t: string): ModelMessage => ({ role: "user", content: t });
const asst = (id: string): ModelMessage => ({ role: "assistant", content: [{ type: "tool-call", toolCallId: id, toolName: "list_dir", input: {} }] });
const tool = (id: string): ModelMessage => ({ role: "tool", content: [{ type: "tool-result", toolCallId: id, toolName: "list_dir", output: { type: "text", value: "ok" } }] });

describe("splitForCompaction", () => {
  it("keeps the task and the newest messages, and summarizes the middle", () => {
    const msgs = [user("task"), asst("1"), tool("1"), asst("2"), tool("2"), asst("3"), tool("3")];
    const { head, middle, tail } = splitForCompaction(msgs, 2);
    expect(head).toEqual([msgs[0]]);
    expect(tail).toEqual([msgs[5], msgs[6]]);
    expect(middle).toEqual(msgs.slice(1, 5));
  });

  it("never starts the kept tail with a tool result, so no result loses its call", () => {
    const msgs = [user("task"), asst("1"), tool("1"), asst("2"), tool("2")];
    const { middle, tail } = splitForCompaction(msgs, 1); // naive cut would keep only tool("2")
    expect(tail[0]?.role).toBe("assistant");
    expect([...middle, ...tail]).toEqual(msgs.slice(1));
  });

  it("leaves a short history alone", () => {
    expect(splitForCompaction([user("task"), asst("1")], 6).middle).toEqual([]);
  });
});

let root: string;
beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), "flint-compact-")));
});
afterAll(() => rm(root, { recursive: true, force: true }));

const usage = { inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 7, text: 7, reasoning: 0 } };
const call = (id: string) => ({
  stream: convertArrayToReadableStream<any>([
    { type: "stream-start", warnings: [] },
    { type: "tool-call", toolCallId: id, toolName: "list_dir", input: JSON.stringify({ path: "." }) },
    { type: "finish", finishReason: { unified: "tool-calls", raw: undefined }, usage },
  ]),
});
const reply = {
  stream: convertArrayToReadableStream<any>([
    { type: "stream-start", warnings: [] },
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: "done" },
    { type: "text-end", id: "t" },
    { type: "finish", finishReason: { unified: "stop", raw: undefined }, usage },
  ]),
};

async function runWith(compaction: false | { contextWindow: number; threshold: number; keepRecent: number }) {
  const model = new MockLanguageModelV4({
    doStream: [call("a"), call("b"), call("c"), reply] as never,
    doGenerate: { content: [{ type: "text", text: "SUMMARY-OF-EARLIER-WORK" }], finishReason: { unified: "stop", raw: undefined }, usage, warnings: [] } as never,
  });
  const events: FlintEvent[] = [];
  for await (const e of createNativeBackend({ model, compaction }).run({ prompt: "look around", workspace: root, mode: "auto" }, new ApprovalBroker())) events.push(e);
  return { model, events };
}

describe("compaction in the native loop", () => {
  it("summarizes older messages once usage passes the threshold, and the next step sees the summary", async () => {
    const { model, events } = await runWith({ contextWindow: 10, threshold: 0.3, keepRecent: 2 });
    expect(events).toContainEqual(expect.objectContaining({ type: "compacted", summarizedMessages: expect.any(Number) }));
    const lastPrompt = JSON.stringify(model.doStreamCalls.at(-1)?.prompt);
    expect(lastPrompt).toContain("SUMMARY-OF-EARLIER-WORK");
    expect(events.at(-1)).toEqual({ type: "done", reason: "complete" });
  });

  it("does nothing when compaction is off, however large the history gets", async () => {
    const { model, events } = await runWith(false);
    expect(events.some((e) => e.type === "compacted")).toBe(false);
    expect(JSON.stringify(model.doStreamCalls.at(-1)?.prompt)).not.toContain("SUMMARY-OF-EARLIER-WORK");
    expect(model.doGenerateCalls).toHaveLength(0);
  });

  it("stays quiet while usage is under the threshold", async () => {
    const { events } = await runWith({ contextWindow: 1_000_000, threshold: 0.8, keepRecent: 2 });
    expect(events.some((e) => e.type === "compacted")).toBe(false);
  });
});
