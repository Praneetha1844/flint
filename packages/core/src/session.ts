import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { ApprovalBroker } from "./approvals";
import type { AgentBackend, FlintEvent, RunInput } from "./events";

export const sessionLogPath = (dir: string, sessionId: string) => path.join(dir, `${sessionId}.jsonl`);

async function appendEvent(file: string, e: FlintEvent): Promise<void> {
  await appendFile(file, JSON.stringify({ ts: Date.now(), ...e }) + "\n");
}

export async function readEvents(file: string): Promise<Array<FlintEvent & { ts: number }>> {
  return (await readFile(file, "utf8")).split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

/** Runs a backend and writes every event to the session's JSONL log (the source of truth for replay) as it streams. */
export async function* runSession(o: {
  backend: AgentBackend;
  input: RunInput;
  broker: ApprovalBroker;
  logDir: string;
  sessionId: string;
  /** False for follow-up prompts in an existing session, so the log keeps a single session_start. */
  first?: boolean;
}): AsyncGenerator<FlintEvent> {
  const file = sessionLogPath(o.logDir, o.sessionId);
  await mkdir(o.logDir, { recursive: true });
  const head: FlintEvent[] = [
    ...(o.first === false ? [] : [{ type: "session_start", sessionId: o.sessionId, backend: o.backend.name, workspace: o.input.workspace, mode: o.input.mode } as FlintEvent]),
    { type: "user_message", text: o.input.prompt },
  ];
  for (const e of head) {
    await appendEvent(file, e);
    yield e;
  }
  for await (const e of o.backend.run(o.input, o.broker)) {
    await appendEvent(file, e);
    yield e;
  }
}
