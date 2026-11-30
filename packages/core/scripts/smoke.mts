// Manual check against the real CLIs. Usage: tsx smoke.mts <claude-code|opencode> <once|deny>
// Spends tokens on the user's own CLI login, so it is never part of `npm test`.
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ApprovalBroker, backendFor, type CliId } from "../src/index";

const [id, decision] = process.argv.slice(2) as [CliId, "once" | "deny"];
const ws = await mkdtemp(path.join(tmpdir(), "flint-smoke-"));
await writeFile(path.join(ws, "hello.txt"), "hello flint\n");
const backend = backendFor(id, { opencodeModel: { providerID: "opencode", modelID: "deepseek-v4.1-flash-free" } });
const broker = new ApprovalBroker();
const started = Date.now();
let text = "";
const types: string[] = [];
for await (const e of backend.run({ prompt: "Read hello.txt, then create upper.txt containing its content uppercased. Reply in one short sentence.", workspace: ws, mode: "ask" }, broker)) {
  types.push(e.type);
  if (e.type === "text_delta") text += e.text;
  else if (e.type === "approval_request") { console.log(`APPROVAL  ${e.tool}: ${e.summary} -> ${decision}`); broker.resolve(e.id, decision); }
  else if (e.type === "tool_call") console.log(`TOOL      ${e.name}`);
  else if (e.type === "tool_result") console.log(`RESULT    ${e.isError ? "ERROR " : ""}${e.output.replace(/\s+/g, " ").slice(0, 90)}`);
  else if (e.type === "usage") console.log(`USAGE     in=${e.inputTokens} out=${e.outputTokens} cost=${e.costUsd ?? "-"}`);
  else if (e.type === "error") console.log(`ERROR     ${e.message}`);
  else if (e.type === "done") console.log(`DONE      ${e.reason}`);
}
await backend.dispose?.();
console.log(`TEXT      ${text.trim().slice(0, 120)}`);
console.log(`FILE      upper.txt = ${await readFile(path.join(ws, "upper.txt"), "utf8").then((s) => JSON.stringify(s.trim()), () => "(not created)")}`);
console.log(`ELAPSED   ${((Date.now() - started) / 1000).toFixed(1)}s`);
process.exit(0);
