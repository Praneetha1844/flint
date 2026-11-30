import type { Decision, FlintEvent, PermissionMode, Todo } from "@flint/core"; // types only: core never ships to the browser

export type Block =
  | { kind: "user"; text: string }
  | { kind: "agent"; text: string }
  | { kind: "thinking"; text: string }
  | { kind: "tool"; id: string; name: string; input: unknown; output?: string; isError?: boolean; status: "running" | "done" | "error"; startedAt?: number; ms?: number; /** How the user answered the approval for this call, if one was needed. */ approval?: Decision }
  | { kind: "todos"; todos: Todo[] }
  | { kind: "approval"; id: string; tool: string; summary: string; detail?: string; decision?: Decision }
  | { kind: "blocked"; tool: string; summary: string; reason: string }
  | { kind: "error"; message: string }
  | { kind: "note"; text: string };

export type ViewState = {
  blocks: Block[];
  running: boolean;
  doneReason?: "complete" | "aborted" | "error";
  usage: { input: number; output: number; cost: number };
  backend?: string;
  workspace?: string;
  mode?: PermissionMode;
};

export const initialState: ViewState = { blocks: [], running: false, usage: { input: 0, output: 0, cost: 0 } };

const last = <T,>(a: T[]): T | undefined => a[a.length - 1];
const replaceLast = (blocks: Block[], b: Block): Block[] => [...blocks.slice(0, -1), b];

/** Folds one event into the view state. `ts` is the event's timestamp in ms, used for tool durations. */
export function reduce(s: ViewState, e: FlintEvent, ts?: number): ViewState {
  const blocks = s.blocks;
  switch (e.type) {
    case "session_start":
      return { ...s, backend: e.backend, workspace: e.workspace, mode: e.mode };
    case "user_message":
      return { ...s, running: true, doneReason: undefined, blocks: [...blocks, { kind: "user", text: e.text }] };
    case "text_delta":
    case "thinking": {
      const kind = e.type === "text_delta" ? "agent" : "thinking";
      const tail = last(blocks);
      return { ...s, blocks: tail?.kind === kind ? replaceLast(blocks, { kind, text: tail.text + e.text }) : [...blocks, { kind, text: e.text }] };
    }
    case "tool_call":
      return { ...s, blocks: [...blocks, { kind: "tool", id: e.id, name: e.name, input: e.input, status: "running", startedAt: ts }] };
    case "tool_result":
      return {
        ...s,
        blocks: blocks.map((b) =>
          b.kind === "tool" && b.id === e.id
            ? { ...b, output: e.output, isError: e.isError, status: e.isError ? "error" : "done", ms: ts && b.startedAt ? ts - b.startedAt : undefined }
            : b,
        ),
      };
    case "approval_request":
      return { ...s, blocks: [...blocks, { kind: "approval", id: e.id, tool: e.tool, summary: e.summary, detail: e.detail }] };
    case "approval_response": {
      const i = blocks.findIndex((b) => b.kind === "approval" && b.id === e.id);
      if (i < 0) return s;
      // Fold the answer into the tool call it was about, so the command is shown once, not twice.
      let t = -1;
      for (let j = i - 1; j >= Math.max(0, i - 4); j--) {
        const b = blocks[j]!;
        if (b.kind === "tool" && !b.approval) {
          t = j;
          break;
        }
      }
      if (t < 0) return { ...s, blocks: blocks.map((b, j) => (j === i && b.kind === "approval" ? { ...b, decision: e.decision } : b)) };
      return { ...s, blocks: blocks.flatMap((b, j) => (j === i ? [] : j === t && b.kind === "tool" ? [{ ...b, approval: e.decision }] : [b])) };
    }
    case "blocked":
      return { ...s, blocks: [...blocks, { kind: "blocked", tool: e.tool, summary: e.summary, reason: e.reason }] };
    case "todo_update": {
      const i = blocks.findIndex((b) => b.kind === "todos");
      const plan: Block = { kind: "todos", todos: e.todos };
      return { ...s, blocks: i >= 0 ? blocks.map((b, j) => (j === i ? plan : b)) : [...blocks, plan] };
    }
    case "compacted":
      return { ...s, blocks: [...blocks, { kind: "note", text: `Summarized ${e.summarizedMessages} earlier messages to stay inside the model's context window.` }] };
    case "usage":
      return { ...s, usage: { input: s.usage.input + e.inputTokens, output: s.usage.output + e.outputTokens, cost: s.usage.cost + (e.costUsd ?? 0) } };
    case "error":
      return { ...s, blocks: [...blocks, { kind: "error", message: e.message }] };
    case "done":
      return { ...s, running: false, doneReason: e.reason };
  }
}

export const reduceAll = (events: Array<FlintEvent & { ts?: number }>): ViewState => events.reduce((s, e) => reduce(s, e, e.ts), initialState);

export const pendingApprovals = (s: ViewState) => s.blocks.filter((b): b is Extract<Block, { kind: "approval" }> => b.kind === "approval" && !b.decision);

/** A command that deletes or discards work. These need a deliberate press-and-hold instead of one click. */
export const isDestructive = (tool: string, summary: string) =>
  tool === "bash" && /\b(rm|rmdir|del|erase)\b|Remove-Item|git\s+(reset\s+--hard|clean|checkout\s+(--\s+)?\.)|drop\s+(table|database)/i.test(summary);
