// A stand-in for the `claude` CLI in stream-json mode, for tests. It plays a scenario chosen by the prompt text:
//   "approve"  asks permission to write a file, then finishes after the answer
//   "outside"  asks to write outside the workspace
//   "powershell" asks to run a command that is on the deny-list
//   "hang"     says hello and then never finishes (a stalled provider)
//   "crash"    prints to stderr and exits with code 3
// Everything it receives is appended to the file named by FAKE_LOG.
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const log = (o) => process.env.FAKE_LOG && appendFileSync(process.env.FAKE_LOG, JSON.stringify(o) + "\n");
const out = (o) => process.stdout.write(JSON.stringify(o) + "\n");
const sessionId = "11111111-2222-3333-4444-555555555555";
log({ argv: process.argv.slice(2), cwd: process.cwd() });

let waiting;
const ask = (tool_name, input) => out({ type: "control_request", request_id: "req_1", request: { subtype: "can_use_tool", tool_name, input } });

function finish(allowed) {
  out({ type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "tu_1", content: allowed ? "File created." : "The user denied this action.", ...(allowed ? {} : { is_error: true }) }] } });
  out({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: allowed ? "Done." : "Understood." } } });
  out({ type: "result", subtype: "success", is_error: false, session_id: sessionId, total_cost_usd: 0.01, usage: { input_tokens: 10, output_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } });
}

createInterface({ input: process.stdin }).on("line", (line) => {
  const msg = JSON.parse(line);
  log({ received: msg });
  if (msg.type === "control_response") {
    const allowed = msg.response?.response?.behavior === "allow";
    if (waiting) return void ((waiting = false), finish(allowed));
    return;
  }
  if (msg.type !== "user") return;
  const prompt = String(msg.message.content);
  out({ type: "system", subtype: "init", session_id: sessionId });
  if (prompt.includes("crash")) {
    process.stderr.write("fake claude: boom\n");
    process.exit(3);
  }
  if (prompt.includes("hang")) return;
  out({ type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "Working. " } } });
  const ws = process.env.FAKE_WORKSPACE;
  let tool = "Write";
  let input = { file_path: `${ws}/out.txt`, content: "hello" };
  if (prompt.includes("outside")) input = { file_path: "C:\\Windows\\fake-outside.txt", content: "x" };
  if (prompt.includes("powershell")) (tool = "PowerShell"), (input = { command: "git push --force origin main" });
  out({ type: "assistant", message: { content: [{ type: "tool_use", id: "tu_1", name: tool, input }] } });
  waiting = true;
  ask(tool, input);
});
