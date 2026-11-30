// Manual check: does an OpenCode session continue after its server was stopped and restarted?
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ApprovalBroker, createOpenCodeBackend } from "../src/index";

const ws = await mkdtemp(path.join(tmpdir(), "flint-restart-"));
await writeFile(path.join(ws, "secret.txt"), "the codeword is PELICAN\n");
const backend = createOpenCodeBackend({ model: { providerID: "opencode", modelID: process.env.OC_MODEL ?? "deepseek-v4.1-flash-free" } });
const ask = async (prompt: string) => {
  let text = "";
  for await (const e of backend.run({ prompt, workspace: ws, mode: "auto" }, new ApprovalBroker())) if (e.type === "text_delta") text += e.text;
  return text.trim().replace(/\s+/g, " ");
};
console.log("1:", (await ask("Read secret.txt and remember the codeword. Reply with just: noted")).slice(0, 80));
await backend.dispose?.();
console.log("server stopped");
console.log("2:", (await ask("Without reading any file, what was the codeword? Answer in one word.")).slice(0, 80));
await backend.dispose?.();
process.exit(0);
