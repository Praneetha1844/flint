import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:net";
import path from "node:path";
import type { ApprovalBroker } from "./approvals";
import type { AgentBackend, FlintEvent, RunInput } from "./events";
import { createGate } from "./permissions";
import { killTree, needsShell } from "./proc";
import { AsyncQueue } from "./queue";
import { resolveInside } from "./workspace";

type Json = any; // OpenCode's HTTP events are third-party data; fields are checked where read

/** Turns OpenCode's SSE events for one session into Flint events. */
export class OpenCodeMapper {
  private assistant = new Set<string>();
  private partType = new Map<string, string>();
  private started = new Set<string>();
  private finished = new Set<string>();
  private sawBusy = false;
  private errored = false;

  map(type: string, p: Json): FlintEvent[] {
    switch (type) {
      case "message.updated":
        if (p.info?.role === "assistant") this.assistant.add(p.info.id);
        return [];
      case "message.part.updated": {
        const part = p.part;
        if (!part || !this.assistant.has(part.messageID)) return [];
        this.partType.set(part.id, part.type);
        if (part.type === "tool") return this.tool(part);
        if (part.type === "step-finish") {
          const t = part.tokens ?? {};
          return [{ type: "usage", inputTokens: (t.input ?? 0) + (t.cache?.read ?? 0) + (t.cache?.write ?? 0), outputTokens: t.output ?? 0, costUsd: part.cost }];
        }
        return [];
      }
      case "message.part.delta": {
        if (!this.assistant.has(p.messageID) || p.field !== "text") return [];
        const kind = this.partType.get(p.partID);
        if (kind === "text") return [{ type: "text_delta", text: p.delta }];
        if (kind === "reasoning") return [{ type: "thinking", text: p.delta }];
        return [];
      }
      case "session.error": {
        this.errored = true;
        const e = p.error ?? {};
        return [{ type: "error", message: String(e.data?.message ?? e.name ?? "OpenCode reported an error"), retryable: !!e.data?.isRetryable }];
      }
      case "session.status":
        if (p.status?.type === "busy") this.sawBusy = true;
        if (p.status?.type === "idle" && this.sawBusy) return [{ type: "done", reason: this.errored ? "error" : "complete" }];
        return [];
      default:
        return [];
    }
  }

  private tool(part: Json): FlintEvent[] {
    const s = part.state ?? {};
    const out: FlintEvent[] = [];
    if (s.status === "running" || s.status === "completed" || s.status === "error") {
      if (!this.started.has(part.callID)) {
        this.started.add(part.callID);
        out.push({ type: "tool_call", id: part.callID, name: part.tool, input: s.input });
      }
    }
    if ((s.status === "completed" || s.status === "error") && !this.finished.has(part.callID)) {
      this.finished.add(part.callID);
      out.push({ type: "tool_result", id: part.callID, output: String(s.status === "error" ? s.error : s.output ?? ""), ...(s.status === "error" ? { isError: true } : {}) });
    }
    return out;
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as { port: number };
      s.close(() => resolve(port));
    });
  });
}

type Server = { url: string; auth: string; child: ChildProcess };

/**
 * Drives the user's installed OpenCode through its local HTTP server. The server listens on 127.0.0.1 only,
 * on a random port, behind a random password. Flint forces OpenCode to ask before edits and commands, then
 * answers those requests through the same gate as every other backend.
 */
export function createOpenCodeBackend(opts: { model?: { providerID: string; modelID: string }; bin?: string; /** How long to wait for OpenCode to stop after an abort before giving up on it. Default 5000. */ abortGraceMs?: number } = {}): AgentBackend {
  let server: Promise<Server> | undefined;
  let sessionId: string | undefined;

  const start = async (): Promise<Server> => {
    const port = await freePort();
    const password = randomBytes(16).toString("hex");
    const child = spawn(/*turbopackIgnore: true*/ opts.bin ?? "opencode", ["serve", "--port", String(port), "--hostname", "127.0.0.1", "--pure"], {
      env: { ...process.env, OPENCODE_SERVER_PASSWORD: password, OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission: { edit: "ask", bash: "ask" } }) },
      shell: needsShell,
      windowsHide: true,
      stdio: "ignore",
    });
    // If this process exits or crashes while the server is up, take the server down with it.
    process.once("exit", () => killTree(child.pid));
    const s = { url: `http://127.0.0.1:${port}`, auth: "Basic " + Buffer.from(`opencode:${password}`).toString("base64"), child };
    for (let i = 0; i < 80; i++) {
      try {
        if ((await fetch(`${s.url}/global/health`, { headers: { authorization: s.auth } })).ok) return s;
      } catch {
        // not listening yet
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    killTree(child.pid);
    throw new Error("OpenCode did not start within 20 seconds.");
  };

  return {
    name: "opencode",
    run(input: RunInput, broker: ApprovalBroker): AsyncIterable<FlintEvent> {
      const queue = new AsyncQueue<FlintEvent>();
      const emit = (e: FlintEvent) => queue.push(e);

      void (async () => {
        let finished = false;
        const ctrl = new AbortController();
        try {
          server ??= start();
          const srv = await server.catch((e) => {
            server = undefined;
            throw e;
          });
          const q = `?directory=${encodeURIComponent(input.workspace)}`;
          const call = (p: string, init: RequestInit = {}) =>
            fetch(srv.url + p + q, { ...init, headers: { authorization: srv.auth, "content-type": "application/json", ...init.headers }, signal: ctrl.signal });

          if (!sessionId) sessionId = ((await (await call("/session", { method: "POST", body: "{}" })).json()) as Json).id;
          const sid = sessionId;
          const gate = createGate({ mode: input.mode, broker, emit, newId: randomUUID });
          const mapper = new OpenCodeMapper();

          const onAbort = () => {
            broker.cancelAll();
            void call(`/session/${sid}/abort`, { method: "POST" }).catch(() => {});
            // A stalled provider may never report idle. Stop listening rather than hang the caller.
            setTimeout(() => ctrl.abort(), opts.abortGraceMs ?? 5000).unref?.();
          };
          input.signal?.addEventListener("abort", onAbort, { once: true });

          const answer = async (p: Json) => {
            const isBash = p.permission === "bash";
            const file: string | undefined = p.metadata?.filepath;
            let denial: string | null = null;
            if (file) {
              try {
                await resolveInside(input.workspace, file);
              } catch {
                denial = `Path is outside the workspace: ${file}`;
              }
            }
            const command = String(p.metadata?.command ?? (p.patterns ?? []).join(" "));
            denial ??= await gate(isBash ? "bash" : "edit_file", isBash ? { command } : { path: file }, isBash ? command : `Edit ${file ? path.relative(input.workspace, file).split(path.sep).join("/") : (p.patterns ?? []).join(", ")}`, typeof p.metadata?.diff === "string" ? p.metadata.diff.slice(0, 6000) : undefined);
            await call(`/permission/${p.id}/reply`, { method: "POST", body: JSON.stringify(denial ? { reply: "reject", message: denial } : { reply: "once" }) });
          };

          const events = await call("/event");
          const reader = events.body!.getReader();
          const dec = new TextDecoder();
          let buf = "";

          await call(`/session/${sid}/prompt_async`, {
            method: "POST",
            body: JSON.stringify({ ...(opts.model ? { model: opts.model } : {}), parts: [{ type: "text", text: input.prompt }] }),
          });

          read: while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let i: number;
            while ((i = buf.indexOf("\n\n")) >= 0) {
              const raw = buf.slice(0, i);
              buf = buf.slice(i + 2);
              const data = raw.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
              if (!data) continue;
              let e: Json;
              try {
                e = JSON.parse(data);
              } catch {
                continue;
              }
              const type: string = e.type ?? e.payload?.type ?? "";
              const props: Json = e.properties ?? e.payload?.properties ?? {};
              if ((props.sessionID ?? props.info?.sessionID ?? props.part?.sessionID) !== sid) continue;
              if (type === "permission.asked") {
                void answer(props).catch(() => {});
                continue;
              }
              for (const ev of mapper.map(type, props)) {
                emit(ev);
                if (ev.type === "done") {
                  finished = true;
                  break read;
                }
              }
            }
          }
          if (!finished) {
            finished = true;
            emit({ type: "done", reason: input.signal?.aborted ? "aborted" : "error" });
          }
        } catch (e) {
          if (!finished) {
            if (!input.signal?.aborted) emit({ type: "error", message: e instanceof Error ? e.message : String(e), retryable: false });
            emit({ type: "done", reason: input.signal?.aborted ? "aborted" : "error" });
          }
        } finally {
          ctrl.abort();
          queue.close();
        }
      })();

      return queue;
    },
    async dispose() {
      if (server) killTree((await server.catch(() => undefined))?.child.pid);
      server = undefined;
    },
  };
}
