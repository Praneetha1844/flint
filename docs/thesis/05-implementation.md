# 5. Implementation

## 5.1 Technology stack

| Layer | Technology | Version used |
|---|---|---|
| Language | TypeScript (strict mode) | 5.9.3 |
| Runtime | Node.js | 22.15.0 |
| Interface | React | 19.3.1 |
| Application framework | Next.js (App Router, Turbopack) | 16.4.6 |
| Desktop shell | Electron | 45.5.0 |
| Model access | Vercel AI SDK (`ai`) with `@ai-sdk/anthropic` and `@ai-sdk/openai` | 7.0.185 |
| Validation | zod | 4.x |
| Motion, palette, toasts, counters | motion, cmdk, sonner, @number-flow/react | 14.14, 1.1, 2.0, 0.6 |
| Markdown and code | react-markdown with remark-gfm, Shiki | 10.1, 4.6 |
| Tests | Vitest | 5.1.2 |
| Packaging | electron-builder | 26.18 |

The agents Flint was developed and tested against were Claude Code 2.1.332 and OpenCode 1.19.6; Codex CLI 0.128.0 and Gemini CLI 0.45.1 are detected but have no adapter.

## 5.2 Repository layout

```
flint/
├─ packages/core/      the library: events, permissions, tools, backends, log
│  ├─ src/             1,171 lines of source, plus 8 test files
│  ├─ test-fixtures/   recorded real CLI output, and two fake CLIs for tests
│  └─ scripts/         manual checks that use real agents (never run by `npm test`)
├─ apps/desktop/       Next.js application and Electron shell
│  ├─ src/app/         pages and HTTP routes
│  ├─ src/components/  14 interface components
│  ├─ src/lib/         event reducer, preferences, live-session hook
│  ├─ src/server/      session registry, API guard, git changes
│  └─ electron/        main process and preload script
├─ bench/              benchmark tasks (10) and the runner
└─ docs/               documentation, thesis and images
```

In total the application and core are about 3,500 lines of source (core 1,171, application 2,334) plus 149 lines for the benchmark runner, and about 1,160 lines of test code.

## 5.3 The core library

### 5.3.1 Event schema and the streaming queue

`events.ts` defines the event union and the `AgentBackend` interface. Backends and tools both need to push events into one ordered stream: model output arrives from the model, but an approval request is raised from inside a tool. A 25-line `AsyncQueue` solves this. It lets any code call `push(event)` while a single consumer iterates the queue with `for await`.

### 5.3.2 The workspace boundary

`resolveInside(root, path)` returns the real location of a path or throws. It resolves symbolic links on the deepest part of the path that exists, re-attaches the part that does not, and rejects anything whose relative path from the real project root starts with `..` or is absolute:

```ts
let probe = abs;
let full: string | undefined;
while (full === undefined) {
  try {
    full = path.join(await realpath(probe), path.relative(probe, abs));
  } catch {
    const parent = path.dirname(probe);
    if (parent === probe) throw new Error(`Cannot resolve path: ${p}`);
    probe = parent;
  }
}
const rel = path.relative(rootReal, full);
if (rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) {
  throw new Error(`Path is outside the workspace: ${p}`);
}
```

Re-attaching the missing part matters because a tool is allowed to *create* a file that does not exist yet; the check must still catch `link-to-outside/new.txt`.

### 5.3.3 The permission gate

The deny-list is a list of regular expressions with a reason for each. Its limits are stated in the source as a known shortcut: it matches command *text*, so an alias or an encoded script could slip past it, which is why Ask mode, not the deny-list, is the real protection.

```ts
const DENY: Array<[RegExp, string]> = [
  [/\brm\s+(?:(?:-[A-Za-z]*[rR][A-Za-z]*|--recursive)\s+)+(?:-\S+\s+)*(?:\/\*?|~\/?|\$HOME\/?|\*)(?:\s|$)/, "recursive delete of a root or home folder"],
  [/\bgit\s+push\b[^\n]*(?:--force\b|--force-with-lease\b|\s-f\b)/, "force push"],
  [/\bformat\s+[A-Za-z]:/i, "formatting a drive"],
  [/\b(?:curl|wget|iwr|Invoke-WebRequest)\b[^|\n]*\|\s*(?:sh|bash|iex|Invoke-Expression)\b/i, "piping a download into a shell"],
  // and four more
];
```

`createGate` ties the pieces together. It checks the deny-list and the `.git` rule, then the mode, then any earlier "always allow", and only then asks. The detail worth noting is the order of two lines: the promise is registered *before* the request event is emitted, so a very fast answer can never be lost.

```ts
const id = deps.newId();
const answer = deps.broker.request(id);   // register first
deps.emit({ type: "approval_request", id, tool, summary, ...(detail ? { detail } : {}) });
const decision = await answer;
```

### 5.3.4 The tools

The native loop has seven tools, each validated with a zod schema. All of them pass through the same `guarded` wrapper: ask the gate first, and throw if it refuses, so the model sees an error result rather than a false success.

| Tool | Behaviour and limits |
|---|---|
| `read_file` | Numbered lines; optional offset and limit; refuses files over 1 MB |
| `write_file` | Creates parent folders |
| `edit_file` | Replaces an exact string; refuses a match that is missing or ambiguous unless `replace_all`; uses split and join so `$` in the replacement stays literal |
| `list_dir` | Folders end in `/`; optional three levels; skips `node_modules`, `.git`, `.next`, `dist`, `out`; at most 500 entries |
| `grep` | JavaScript regular expression; skips binary and large files; at most 200 matches |
| `bash` | PowerShell on Windows, `sh` elsewhere; timeout up to 120 s; output capped at 64 KB |
| `todo_write` | Publishes the plan as a `todo_update` event |

Paths in results always use forward slashes so the model sees one style on every system. The `bash` tool deserves a note on stopping. On Windows, killing a shell does not kill the programs it started, so Flint stops a command by running `taskkill /pid <pid> /T /F`, which ends the whole process tree by its process id. This function (`killTree`) was changed during the project to *wait* for `taskkill` to finish, after a test showed that a script exiting immediately after calling it could leave a process behind (Section 6.6).

### 5.3.5 The native loop

The loop uses the AI SDK's `streamText` with the tools and a step limit (40 by default). The SDK emits a stream of typed parts, and the loop maps them to Flint events:

| SDK part | Flint event |
|---|---|
| `text-delta` | `text_delta` |
| `reasoning-delta` | `thinking` |
| `tool-call` | `tool_call` |
| `tool-result` / `tool-error` | `tool_result` (error flagged) |
| `finish` | `usage` |
| `error` | `error` |

The conversation history lives in the backend's closure, so a follow-up message continues the same conversation. The system prompt is short: it names the project folder, the shell, and asks the model to read before editing, prefer small edits, run the tests, and say plainly what it did not check.

### 5.3.6 Context compaction

Long sessions can exceed a model's context window. Before each step the loop checks the last step's input size against a threshold (80% of a 200,000-token window by default). If it is exceeded, the loop asks the model to summarize the middle of the conversation and continues with three parts: the first message (the task), the summary, and the last few messages kept word for word.

The one subtle rule is where the cut falls. A model provider rejects a *tool result* whose *tool call* is no longer in the conversation. The splitting function therefore moves the cut earlier until the kept tail does not begin with a tool result. A test builds exactly this situation and checks the rule. Compaction can be switched off, so its effect can be measured (Section 6.7).

### 5.3.7 Session log

`runSession` wraps any backend. It writes `session_start` and `user_message`, then each event the backend yields, one JSON object per line with a timestamp, and yields them onward. The follow-up messages in a session add a `user_message` but not a second `session_start`.

## 5.4 Adapters for existing agents

### 5.4.1 Claude Code

The adapter starts `claude` with these arguments:

```
claude -p --input-format stream-json --output-format stream-json --verbose
       --include-partial-messages --permission-mode manual
       --permission-prompts host --permission-prompt-tool stdio
       [--model <m>] [--resume <session id>]
```

The working directory is the project folder. The user's prompt is sent as one JSON line on the program's input. A `ClaudeMapper` class turns each JSON line the program prints into events:

| Line from `claude` | Flint event |
|---|---|
| `system` / `init` | (records the session id for `--resume`) |
| `stream_event` with a text or thinking delta | `text_delta` or `thinking` |
| `assistant` message with a `tool_use` block | `tool_call` (once per call id); a `TodoWrite` call also gives `todo_update` |
| `user` message with a `tool_result` block | `tool_result` |
| `result` | `usage` (including the reported cost), then `done` or `error` and `done` |

When the program needs permission it prints a `control_request` of subtype `can_use_tool`. The adapter checks that any path in the request is inside the project, maps the tool name to Flint's (Claude Code's `Bash` and, on Windows, its separate `PowerShell` tool both map to Flint's shell rules, so the deny-list applies to both), asks the gate, and replies:

```json
{"type":"control_response","response":{"subtype":"success","request_id":"…",
  "response":{"behavior":"allow","updatedInput":{…}}}}
```

with `behavior` set to `deny` and a message if the answer is no. The PowerShell mapping was found by running the adapter on the developer's machine, where a denied run unexpectedly asked about a tool called `PowerShell` that the first version did not recognize (Section 6.6).

### 5.4.2 OpenCode

OpenCode exposes an HTTP server. The adapter starts one per backend instance with these properties:

- it listens on `127.0.0.1` on a random free port;
- it requires HTTP basic authentication with a random 32-character password, passed in an environment variable;
- it is started with the setting `{"permission":{"edit":"ask","bash":"ask"}}` in another environment variable, because the default agent does not ask (Section 3.6);
- the adapter waits up to 20 seconds for its health endpoint before using it.

A run creates (or continues) an OpenCode session for the project folder, opens the event stream, sends the prompt, and maps events:

| OpenCode event | Flint event |
|---|---|
| `message.updated` (assistant role) | (registers the message so the user's own text is not echoed) |
| `message.part.updated` for a tool: running, completed, error | `tool_call` once, then `tool_result` once |
| `message.part.delta` for a text or reasoning part | `text_delta` or `thinking` |
| `message.part.updated` of type `step-finish` | `usage` |
| `session.status` busy then idle | `done` |
| `session.error` | `error`, then `done` |
| `permission.asked` | the gate; the reply is `once` or `reject` |

Two operational details came from testing. A session survives its server being stopped and restarted (checked with a real model, which remembered a secret across the restart), so an idle server can be stopped after five minutes without losing the conversation. And a stalled provider may never report that it is idle, so after an abort the adapter waits a short, bounded time and then stops listening rather than hanging its caller (Section 6.6).

### 5.4.3 Provider detection

`detectClis` runs `--version` for each known program (`claude`, `opencode`, `codex`, `gemini`) with a timeout, through a shell on Windows because npm installs `.cmd` launchers. It takes about 1.5 seconds for all four. This is the *free* check. The *paid* check, `testBackend`, sends one short prompt through the real adapter and reports whether the agent answered, and only runs when the user presses Test.

## 5.5 The application

### 5.5.1 Session registry and routes

The server keeps live sessions in a map on `globalThis` (so a development hot reload does not drop them). Each holds its backend, its approval broker, the events so far and its listeners. When a run ends, a timer stops the backend's processes after five idle minutes, and starting a new run cancels the timer. There are twelve route files; Appendix B lists them.

### 5.5.2 Streaming to the browser

The events route sends each event as a server-sent event with its index as `id`. A client that reconnects sends `Last-Event-ID` and receives only what it missed, and a 15-second comment keeps the connection alive. If a session is not live (the application was restarted), the route answers 404 and the browser loads the same events from the log instead and shows the session read-only.

### 5.5.3 The reducer

All of the timeline is one pure function, `reduce(state, event)`, which turns the event stream into a list of blocks: user messages, agent text, thinking, tool calls, plans, approvals, blocks, errors and notes. Because it is pure it is tested without a browser, and replay uses it too: replay at position *n* is simply the reducer applied to the first *n* events.

One refinement came from using the interface. At first an answered approval stayed in the timeline as a second copy of the command. The reducer now folds the answer into the tool call it belongs to, as a small "Approved" or "Denied" mark, so each command is shown once.

### 5.5.4 The screens

Figures 5.1 to 5.7 are screenshots of the running application. They were captured from a real session in which OpenCode, working in a small demonstration project, added cursor pagination to a function and its tests, with each approval answered through the interface.

![Figure 5.1: Launch screen. Flint lists the agents it found and offers a test for each.](../images/screenshots/01-launch.png)

![Figure 5.2: An action waiting for approval, showing the exact change.](../images/screenshots/03-approval.png)

![Figure 5.3: A finished session: tool cards with their approvals, an expanded command, and the syntax-highlighted diff of what changed.](../images/screenshots/02-session.png)

![Figure 5.4: Replay of the same session, scrubbed to 58%. The inspector shows the raw event.](../images/screenshots/04-replay.png)

![Figure 5.5: Providers and settings.](../images/screenshots/05-settings.png)

![Figure 5.6: Light theme, from the same design tokens.](../images/screenshots/06-light-theme.png)

![Figure 5.7: Command palette.](../images/screenshots/07-command-palette.png)

### 5.5.5 Readable agent output

Agent replies are rendered with `react-markdown` and GitHub-style tables. Raw HTML is never rendered, and only `http` and `https` links are clickable and open with `rel="noopener noreferrer"`. This replaced a hand-written renderer that handled only a small subset of markdown. Using a long real session (a Claude Code run that listed a project's files) exposed three faults in it: tables were shown as a single line of pipe characters, nested lists were flattened, and inline code inside bold text was not rendered. Tests now cover each of them, and also check that scripts and `javascript:` links cannot be rendered (Section 6.6).

Tool cards show the command on the header line, truncated, and the **full command**, wrapped and copyable, when expanded. Code in fenced blocks and in the diff is highlighted with Shiki, loaded on first use with eleven languages and its JavaScript regular-expression engine (no WebAssembly), and tokenized per hunk so an unbalanced quote in one hunk cannot colour the next.

### 5.5.6 The changes panel

The diff shown beside the timeline comes from `git status` and `git diff` run in the project folder. Because an agent can write files in that folder, including `.git/config`, Flint's own git calls disable every setting through which git runs a program named by the repository: `core.fsmonitor`, hooks, external diff and text converters, and optional locks. This was added after a security review (Section 7.4).

## 5.6 The API guard and the Electron shell

### 5.6.1 Guard

Every route first calls a guard. It rejects a request whose `Host` header is not `127.0.0.1` or `localhost` (which defeats DNS rebinding), whose `Origin` header names another host, or, in the desktop application, which lacks a per-launch cookie. The cookie is created by the main process when it starts, is `HttpOnly` and `SameSite=Strict`, and is set only in the application's own window, so a web page in a browser never has it.

### 5.6.2 Main process

The main process takes a single-instance lock, picks a free port, starts the production Next server as a child process (the Electron binary itself, run in its Node mode), waits until it answers, sets the cookie, and opens a window with `contextIsolation` and `sandbox` on and `nodeIntegration` off. Links to the web open in the user's browser, and the window may not navigate anywhere else. The preload script exposes exactly two functions to the page, `pickFolder` and `saveKey`.

API keys are saved by the main process with Electron's `safeStorage`, which encrypts with the Windows account. The page hands the key to the main process, which stores the ciphertext and passes the plain key to the server's memory over an internal request that needs a token only the main process holds. The key is never returned to the page. A manual check run against the open window confirmed that the stored file contains ciphertext, that the page cannot call the key route directly, and that an unknown provider is refused.

When the window closes, the main process asks the server to stop its sessions and agent processes, then stops the server. A manual check closed the window and confirmed that neither the server nor the application remained.

## 5.7 Packaging

`electron-builder` produces an unpacked application and a Windows installer (about 211 MB). Two problems appeared. Next.js's `standalone` output uses symbolic links for packages marked as external, and Windows refuses to create them without developer mode, so the packager failed; the AI packages are therefore bundled instead of externalized, which leaves no links. And because the Next server runs as a child process and needs real files and a real working folder, the application is not packed into an `asar` archive. The unpacked application was launched, its window found, its agents detected, its API confirmed locked, and its shutdown confirmed clean.

## 5.8 The benchmark

The runner (`bench/src/run.ts`) loads the task folders, and for each chosen backend and task: copies the starting repository to a new temporary folder, builds the backend through the same factory the application uses, runs it in Auto mode with a timeout, counts tool calls, tokens and cost from the events, and runs the task's hidden verifier. Results are written after each task, so an interrupted run keeps what finished, and the Benchmarks screen reads the latest report.

A task folder holds the starting `repo/`, the `prompt.txt`, a `verify.mjs` and a `solution/`. A small shared library gives verifiers a `load` function that imports the agent's code fresh and an `assert`/`check` pair that exit with a status. Appendix C lists the ten tasks.
