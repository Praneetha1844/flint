// A stand-in for `opencode serve`, for tests. It speaks just enough of the HTTP and SSE API for Flint's adapter,
// requires the same basic-auth password, and plays a scripted scenario chosen by the prompt text:
//   "approve"  edit tool that asks permission, then finishes after the reply
//   "hang"     goes busy and never finishes, and ignores abort (a stalled provider)
// Every request the adapter makes is appended to the file named by FAKE_LOG.
import { appendFileSync } from "node:fs";
import { createServer } from "node:http";

const port = Number(process.argv[process.argv.indexOf("--port") + 1]);
const password = process.env.OPENCODE_SERVER_PASSWORD;
const log = (o) => process.env.FAKE_LOG && appendFileSync(process.env.FAKE_LOG, JSON.stringify(o) + "\n");
let sse;
let pendingPermission;
const send = (type, properties) => sse?.write(`data: ${JSON.stringify({ type, properties })}\n\n`);
const sid = "ses_fake";
const mid = "msg_asst";

function play(prompt) {
  send("session.status", { sessionID: sid, status: { type: "busy" } });
  if (prompt.includes("hang")) return; // never finishes
  send("message.updated", { sessionID: sid, info: { id: mid, role: "assistant", sessionID: sid } });
  const file = prompt.includes("outside") ? "C:\\Windows\\fake-outside.txt" : process.env.FAKE_WORKSPACE + "/out.txt";
  send("message.part.updated", { sessionID: sid, part: { id: "p1", messageID: mid, sessionID: sid, type: "tool", tool: "write", callID: "call_1", state: { status: "running", input: { filePath: file } } } });
  pendingPermission = "per_1";
  send("permission.asked", { id: "per_1", sessionID: sid, permission: "edit", patterns: [file], metadata: { filepath: file, diff: "--- a\n+++ b\n@@ -0,0 +1 @@\n+hello" } });
}

function finish(rejected) {
  const state = rejected ? { status: "error", input: {}, error: "rejected" } : { status: "completed", input: {}, output: "Wrote file successfully." };
  send("message.part.updated", { sessionID: sid, part: { id: "p1", messageID: mid, sessionID: sid, type: "tool", tool: "write", callID: "call_1", state } });
  send("message.part.updated", { sessionID: sid, part: { id: "p2", messageID: mid, sessionID: sid, type: "text", text: "" } });
  send("message.part.delta", { sessionID: sid, messageID: mid, partID: "p2", field: "text", delta: rejected ? "Understood." : "Done." });
  send("message.part.updated", { sessionID: sid, part: { id: "p3", messageID: mid, sessionID: sid, type: "step-finish", tokens: { input: 10, output: 5, cache: { read: 0, write: 0 } }, cost: 0 } });
  send("session.status", { sessionID: sid, status: { type: "idle" } });
}

createServer((req, res) => {
  const body = [];
  req.on("data", (c) => body.push(c));
  req.on("end", () => {
    const url = new URL(req.url, "http://x");
    const expected = "Basic " + Buffer.from(`opencode:${password}`).toString("base64");
    if (req.headers.authorization !== expected) {
      log({ unauthorized: url.pathname });
      res.writeHead(401).end();
      return;
    }
    const text = Buffer.concat(body).toString();
    log({ method: req.method, path: url.pathname, directory: url.searchParams.get("directory"), body: text ? JSON.parse(text) : undefined });
    if (url.pathname === "/global/health") return void res.writeHead(200, { "content-type": "application/json" }).end('{"healthy":true}');
    if (url.pathname === "/session" && req.method === "POST") return void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ id: sid }));
    if (url.pathname === "/event") {
      res.writeHead(200, { "content-type": "text/event-stream" });
      sse = res;
      send("server.connected", {});
      return;
    }
    if (url.pathname.endsWith("/prompt_async")) {
      res.writeHead(204).end();
      setTimeout(() => play(JSON.parse(text).parts[0].text), 20);
      return;
    }
    if (url.pathname.startsWith("/permission/") && url.pathname.endsWith("/reply")) {
      res.writeHead(200, { "content-type": "application/json" }).end("true");
      if (pendingPermission) {
        pendingPermission = undefined;
        setTimeout(() => finish(JSON.parse(text).reply === "reject"), 20);
      }
      return;
    }
    res.writeHead(200).end("{}"); // abort and anything else
  });
}).listen(port, "127.0.0.1");
