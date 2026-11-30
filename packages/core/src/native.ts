import { randomUUID } from "node:crypto";
import { type LanguageModel, type ModelMessage, stepCountIs, streamText } from "ai";
import type { ApprovalBroker } from "./approvals";
import type { AgentBackend, FlintEvent, RunInput } from "./events";
import { type CompactionOptions, compactMessages, estimateTokens } from "./compaction";
import { createGate } from "./permissions";
import { AsyncQueue } from "./queue";
import { createTools } from "./tools";

const shell = process.platform === "win32" ? "PowerShell" : "sh";

function instructions(workspace: string): string {
  return [
    "You are Flint, a coding agent working inside a single project folder.",
    `Workspace: ${workspace}. All paths are relative to it. You cannot reach outside it.`,
    `The bash tool runs ${shell} commands in the workspace.`,
    "Read before you edit. Prefer edit_file over rewriting whole files. Run the project's tests after changing code.",
    "Use todo_write for any task with more than two steps. Keep replies short and say plainly what you did and what you did not check.",
  ].join("\n");
}

/** Flint's own loop: a model with tools, behind the permission gate. Conversation history lives in this closure. */
export function createNativeBackend(opts: { model: LanguageModel; name?: string; maxSteps?: number; compaction?: CompactionOptions | false }): AgentBackend {
  // shortcut: compaction shortens the messages sent within one run only. The next run starts from the full history and compacts again if needed.
  const history: ModelMessage[] = [];

  return {
    name: opts.name ?? "flint-native",
    run(input: RunInput, broker: ApprovalBroker): AsyncIterable<FlintEvent> {
      const queue = new AsyncQueue<FlintEvent>();
      const emit = (e: FlintEvent) => queue.push(e);

      void (async () => {
        let failed = false;
        input.signal?.addEventListener("abort", () => broker.cancelAll(), { once: true });
        try {
          const gate = createGate({ mode: input.mode, broker, emit, newId: randomUUID });
          const tools = createTools({ workspace: input.workspace, gate, emit, signal: input.signal });
          history.push({ role: "user", content: input.prompt });

          const result = streamText({
            model: opts.model,
            instructions: instructions(input.workspace),
            messages: history,
            tools,
            stopWhen: stepCountIs(opts.maxSteps ?? 40),
            abortSignal: input.signal,
            prepareStep: opts.compaction === false ? undefined : async ({ messages, steps }) => {
              const c: CompactionOptions = opts.compaction || {};
              const used = steps.at(-1)?.usage.inputTokens ?? estimateTokens(messages);
              if (used < (c.contextWindow ?? 200_000) * (c.threshold ?? 0.8)) return undefined;
              const r = await compactMessages(opts.model, messages, c.keepRecent ?? 6);
              if (!r) return undefined;
              emit({ type: "compacted", summarizedMessages: r.summarized, tokensBefore: used });
              return { messages: r.messages };
            },
          });

          for await (const part of result.fullStream) {
            switch (part.type) {
              case "text-delta":
                emit({ type: "text_delta", text: part.text });
                break;
              case "reasoning-delta":
                emit({ type: "thinking", text: part.text });
                break;
              case "tool-call":
                emit({ type: "tool_call", id: part.toolCallId, name: part.toolName, input: part.input });
                break;
              case "tool-result":
                emit({ type: "tool_result", id: part.toolCallId, output: typeof part.output === "string" ? part.output : JSON.stringify(part.output) });
                break;
              case "tool-error":
                emit({ type: "tool_result", id: part.toolCallId, output: part.error instanceof Error ? part.error.message : String(part.error), isError: true });
                break;
              case "finish":
                emit({ type: "usage", inputTokens: part.totalUsage.inputTokens ?? 0, outputTokens: part.totalUsage.outputTokens ?? 0 });
                break;
              case "error":
                failed = true;
                emit({ type: "error", message: part.error instanceof Error ? part.error.message : String(part.error), retryable: false });
                break;
            }
          }
          history.push(...(await result.response).messages);
        } catch (e) {
          failed = true;
          emit({ type: "error", message: e instanceof Error ? e.message : String(e), retryable: false });
        } finally {
          emit({ type: "done", reason: input.signal?.aborted ? "aborted" : failed ? "error" : "complete" });
          queue.close();
        }
      })();

      return queue;
    },
  };
}
