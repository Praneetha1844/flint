import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import type { ApprovalBroker } from "./approvals";
import type { AgentBackend, FlintEvent, RunInput, Todo } from "./events";
import { changeDetail, createGate } from "./permissions";
import { killTree } from "./proc";
import { AsyncQueue } from "./queue";
import { resolveInside } from "./workspace";

type Json = any; // the CLI's stream-json is third-party data; each field is checked where it is read

const text = (c: unknown): string =>
  typeof c === "string" ? c : Array.isArray(c) ? c.map((b: Json) => (b?.type === "text" ? b.text : "")).join("") : JSON.stringify(c ?? "");

/** Turns Claude Code's stream-json lines into Flint events. Stateful only to avoid duplicate tool_call events. */
export class ClaudeMapper {
  sessionId?: string;
  private seen = new Set<string>();

  map(raw: Json): FlintEvent[] {
    switch (raw?.type) {
      case "system":
        if (raw.subtype === "init") this.sessionId = raw.session_id;
        return [];
      case "stream_event": {
        const d = raw.event?.type === "content_block_delta" ? raw.event.delta : undefined;
        if (d?.type === "text_delta") return [{ type: "text_delta", text: d.text }];
        if (d?.type === "thinking_delta") return [{ type: "thinking", text: d.thinking }];
        return [];
      }
      case "assistant": {
        const out: FlintEvent[] = [];
        for (const b of raw.message?.content ?? []) {
          if (b.type !== "tool_use" || this.seen.has(b.id)) continue;
          this.seen.add(b.id);
          out.push({ type: "tool_call", id: b.id, name: b.name, input: b.input });
          if (b.name === "TodoWrite" && Array.isArray(b.input?.todos)) {
            const todos: Todo[] = b.input.todos.map((t: Json) => ({
              content: String(t.content),
              status: t.status === "completed" ? "done" : t.status === "in_progress" ? "in_progress" : "pending",
            }));
            out.push({ type: "todo_update", todos });
          }
        }
        return out;
      }
      case "user": {
        const out: FlintEvent[] = [];
        for (const b of Array.isArray(raw.message?.content) ? raw.message.content : []) {
          if (b.type === "tool_result") out.push({ type: "tool_result", id: b.tool_use_id, output: text(b.content), ...(b.is_error ? { isError: true } : {}) });
        }
        return out;
      }
      case "result": {
        const u = raw.usage ?? {};
        const events: FlintEvent[] = [
          {
            type: "usage",
            inputTokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
            outputTokens: u.output_tokens ?? 0,
            costUsd: raw.total_cost_usd,
          },
        ];
        if (raw.subtype !== "success" || raw.is_error) {
          events.push({ type: "error", message: String(raw.result ?? raw.subtype ?? "Claude Code reported an error"), retryable: false });
          events.push({ type: "done", reason: "error" });
        } else events.push({ type: "done", reason: "complete" });
        return events;
      }
      default:
        return [];
    }
  }
}

/** Claude Code's tool names mapped to the names Flint's permission rules know. */
const isShell = (tool: string) => tool === "Bash" || tool === "PowerShell"; // Claude Code uses PowerShell on Windows

export function gateName(tool: string): string {
  if (tool === "Write") return "write_file";
  if (tool === "Edit" || tool === "MultiEdit" || tool === "NotebookEdit") return "edit_file";
  if (isShell(tool)) return "bash";
  if (tool === "Read" || tool === "Glob" || tool === "Grep" || tool === "LS") return "read_file";
  return tool;
}

const pathOf = (input: Json): string | undefined => input?.file_path ?? input?.notebook_path ?? input?.path;

function detailOf(tool: string, input: Json): string | undefined {
  if (tool === "Write" && typeof input?.content === "string") return changeDetail(undefined, input.content);
  if (tool === "Edit" && typeof input?.new_string === "string") return changeDetail(input.old_string, input.new_string);
  if (tool === "MultiEdit" && Array.isArray(input?.edits)) return input.edits.slice(0, 5).map((e: Json) => changeDetail(e.old_string, String(e.new_string ?? ""), 20)).join("\n");
  return undefined;
}

function summarize(tool: string, input: Json): string {
  if (isShell(tool)) return String(input?.command ?? "");
  const p = pathOf(input);
  return p ? `${tool} ${p}` : `${tool} ${JSON.stringify(input ?? {}).slice(0, 120)}`;
}

/**
 * Drives the user's installed Claude Code CLI over stdio. Claude Code keeps its own login, so no key is needed.
 * Permission prompts come to Flint, which answers them through the same gate the native loop uses.
 */
export function createClaudeCodeBackend(opts: { model?: string; bin?: string; /** Arguments placed before Flint's own, for example a script path when `bin` is node. */ binArgs?: string[] } = {}): AgentBackend {
  let resume: string | undefined;

  return {
    name: "claude-code",
    run(input: RunInput, broker: ApprovalBroker): AsyncIterable<FlintEvent> {
      const queue = new AsyncQueue<FlintEvent>();
      const emit = (e: FlintEvent) => queue.push(e);
      const gate = createGate({ mode: input.mode, broker, emit, newId: randomUUID });
      const mapper = new ClaudeMapper();
      let finished = false;
      let stderr = "";

      const args = [
        ...(opts.binArgs ?? []),
        "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
        "--permission-mode", "manual", "--permission-prompts", "host", "--permission-prompt-tool", "stdio",
        ...(opts.model ? ["--model", opts.model] : []),
        ...(resume ? ["--resume", resume] : []),
      ];
      const child = spawn(/*turbopackIgnore: true*/ opts.bin ?? "claude", args, { cwd: input.workspace, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
      const send = (o: object) => child.stdin.write(JSON.stringify(o) + "\n");

      const stop = () => {
        broker.cancelAll();
        killTree(child.pid);
      };
      input.signal?.addEventListener("abort", stop, { once: true });
      child.stderr.on("data", (d) => (stderr = (stderr + d).slice(-2000)));

      const answer = async (id: string, tool: string, toolInput: Json) => {
        let denial: string | null = null;
        const p = pathOf(toolInput);
        if (p) {
          try {
            await resolveInside(input.workspace, p);
          } catch {
            denial = `Path is outside the workspace: ${p}`;
          }
        }
        denial ??= await gate(gateName(tool), isShell(tool) ? { command: toolInput?.command } : toolInput, summarize(tool, toolInput), detailOf(tool, toolInput));
        send({
          type: "control_response",
          response: {
            subtype: "success",
            request_id: id,
            response: denial ? { behavior: "deny", message: denial } : { behavior: "allow", updatedInput: toolInput },
          },
        });
      };

      createInterface({ input: child.stdout }).on("line", (line) => {
        let raw: Json;
        try {
          raw = JSON.parse(line);
        } catch {
          return; // not JSON; ignore
        }
        if (raw.type === "control_request" && raw.request?.subtype === "can_use_tool") {
          void answer(raw.request_id, raw.request.tool_name, raw.request.input).catch(() => {});
          return;
        }
        for (const e of mapper.map(raw)) {
          if (e.type === "done") finished = true;
          emit(e);
        }
        if (raw.type === "result") {
          resume = mapper.sessionId ?? raw.session_id ?? resume;
          child.stdin.end();
        }
      });

      child.on("error", (e) => {
        emit({ type: "error", message: `Could not start Claude Code: ${e.message}`, retryable: false });
      });
      child.on("close", (code) => {
        if (!finished) {
          if (input.signal?.aborted) emit({ type: "done", reason: "aborted" });
          else {
            emit({ type: "error", message: `Claude Code exited with code ${code}. ${stderr.trim()}`.trim(), retryable: false });
            emit({ type: "done", reason: "error" });
          }
        }
        queue.close();
      });

      send({ type: "user", message: { role: "user", content: input.prompt } });
      return queue;
    },
  };
}
