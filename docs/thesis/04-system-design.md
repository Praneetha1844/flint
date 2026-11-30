# 4. System design

## 4.1 Design principles

Five principles guided every decision, and later sections refer back to them.

1. **One stream, many producers.** Whatever an agent is, it is reduced to the same events. Everything downstream (interface, log, replay, benchmark) depends only on events.
2. **The core knows nothing about the interface.** The library that runs agents has no web or desktop imports. It can be driven by a test, a script or the benchmark runner exactly as by the application.
3. **Ask by default; refuse when unsure.** The default mode asks before changing anything, and a path or command Flint cannot judge is treated as not allowed.
4. **Show the thing itself.** An approval card shows the actual command or the actual change, not a description of it.
5. **Record everything, replay for free.** Each event is appended to a log as it happens. Replay reads the log; it never calls a model.

## 4.2 Architecture

Figure 4.1 shows the four layers. The Electron shell owns the window and the things only a native process can do. The Next.js application renders the interface and exposes HTTP routes. The core library holds the event schema, the permission gate, the tools, the session log and the three backends. External programs (model APIs, the `claude` command, an `opencode` server) and the project folder sit outside Flint.

![Figure 4.1: System architecture](../images/diagrams/architecture-overview.svg)

The most important property of this layout is that the arrow from the application to the core is an ordinary function call. The application never "talks to an agent" directly; it asks the core to run a backend and receives events.

## 4.3 The event model

Every backend produces a sequence of the following events. The complete definition is in Appendix A.

| Event | Meaning |
|---|---|
| `session_start`, `user_message`, `done` | The boundaries of a session and of each run |
| `text_delta`, `thinking` | Streaming model output, and its reasoning text if the model shows it |
| `tool_call`, `tool_result` | A tool starting, and its outcome (with an error flag) |
| `approval_request`, `approval_response` | The agent is waiting for a person, and the answer |
| `blocked` | The deny-list refused an action |
| `todo_update` | The agent's plan changed |
| `compacted` | Older messages were summarized to stay within the model's context window |
| `usage` | Tokens and cost, as an *increment* that consumers add up |
| `error` | A failure, with a flag saying whether retrying could help |

Two design choices deserve explanation. First, `usage` is an increment rather than a running total. The three backends report usage at different moments (once at the end, once per step), and increments can be summed whatever the rhythm. Second, `approval_request` carries an optional `detail`, a short plus-and-minus preview of the change, so that the person approves what will actually happen.

## 4.4 One interface, three backends

A backend is any object with this shape:

```ts
interface AgentBackend {
  readonly name: string;
  run(input: RunInput, approvals: ApprovalBroker): AsyncIterable<FlintEvent>;
  dispose?(): Promise<void>;
}
```

`run` takes the prompt, the project folder, the permission mode and an abort signal, and returns an asynchronous stream of events. `dispose` stops any process the backend started. Figure 4.2 shows the three implementations.

![Figure 4.2: Three backends behind one interface](../images/diagrams/backends.svg)

The three backends differ in *where the loop runs* and *how a permission request reaches Flint*:

- The **native loop** runs inside the Flint process. Its tools call the permission gate directly before they run.
- The **Claude Code adapter** starts the `claude` program and exchanges JSON lines with it. When the program wants to use a tool that needs permission it sends a request; the adapter asks the gate and replies with allow or deny.
- The **OpenCode adapter** starts a local `opencode serve` process and talks to it over HTTP. Events arrive as server-sent events, and permission requests are answered with an HTTP call.

In all three, the question "may this happen?" is answered by the same function.

## 4.5 The permission model

### 4.5.1 The gate

Figure 4.3 shows how the gate decides. A tool call is first checked against the **deny-list**, which blocks a short list of dangerous commands (a forced push, a recursive delete of a root or home folder, formatting a drive, piping a download into a shell) and any edit to the `.git` folder. A block applies in **every mode** and the model is told the action was refused. If the call is not blocked, the **mode** decides whether a person must approve it:

| Mode | Reads | Edits | Commands |
|---|---|---|---|
| **Ask** (default) | automatic | ask | ask |
| **Auto-edit** | automatic | automatic | ask |
| **Auto** | automatic | automatic | automatic (deny-list still applies) |

When approval is needed, the gate emits `approval_request` and the run *waits on a promise*. The interface answers through an HTTP call, which resolves the promise. "Always allow" remembers the answer for the same tool (and, for commands, the same first word) for the rest of the session. Aborting a run denies every request still waiting, so a paused run can never hang.

![Figure 4.3: How the permission gate decides](../images/diagrams/permission-gate.svg)

### 4.5.2 The folder boundary

Separately from the gate, every file path a tool receives is resolved against the project folder and refused if it ends up outside it. The check follows symbolic links and Windows junctions on the part of the path that exists, then re-attaches the part that does not, so a link inside the project cannot be used to reach outside it. The adapters apply the same check to the paths in the requests they receive from the third-party programs.

### 4.5.3 Dangerous commands need effort

A click is too easy for an action that cannot be undone. For commands that delete or discard work (recursive deletes, `git reset --hard`, `git clean`, dropping tables), the approval card replaces the button with a **press-and-hold** control that fills over one second and also works from the keyboard by holding Enter or Space. The one-key shortcuts for approving are disabled for these commands.

### 4.5.4 Life of an approval

Figure 4.4 follows one action that needs approval, from the model's request to the result appearing in the timeline.

![Figure 4.4: Life of one action that needs approval](../images/diagrams/approval-sequence.svg)

## 4.6 Session log and replay

The session runner wraps any backend. For each event it appends one line to `<session id>.jsonl`, with a timestamp, and yields the event onward. The first line is `session_start`. Because the log is the full event stream, it is the single source of truth for three things: the history shown when a past session is opened, the **replay** view, and (through the same reducer) the interface of a live session. Replay never calls a model, so it costs nothing and cannot differ from what happened.

## 4.7 The application programming interface

The Next.js routes are a thin layer over the core. Appendix B lists them. Three details matter.

- **Streaming with resume.** Events reach the browser as server-sent events [10]. Each event carries its position as its `id`; on reconnection the browser sends `Last-Event-ID` and the server replays from the next event, so a dropped connection loses nothing.
- **Sessions live in memory while running.** A registry holds each running session with its approval broker and its backend. The log on disk is the durable record; a session from an earlier launch has no live process, so it opens read-only from its log.
- **Every route passes a guard** (Section 5.6) that rejects requests that did not come from the application's own window.

## 4.8 Interface design

The interface was designed before it was built, as a canvas of seven screens and a foundations page, and then revised after the developer asked for a quieter, denser look in the manner of Linear or Notion rather than a warm editorial style. The final language has these parts:

- **Surfaces and colour.** A neutral cool-grey scale in four steps, with *one* indigo accent used only for what needs attention: work in progress, a pending approval, the primary action. Green and red appear only for success and removal.
- **Type.** Geist for the interface and Geist Mono for code, commands and paths; titles in the same family at weight 600.
- **Layout.** A 264-pixel sidebar of sessions, a reading column for the timeline and composer, and a 440-pixel panel for the diff. The same tokens drive a light theme.
- **Motion that explains.** Cards rise as they arrive, a running tool shimmers, expanded cards open with a spring, counters roll as tokens accumulate, and the timeline follows the stream until the person scrolls up, then offers "Jump to latest". All animation is removed when the system's reduced-motion setting is on.
- **Keyboard first.** A command palette (Ctrl+K), single-key approval answers, and a visible shortcut on each control.

Chapter 5 shows the finished screens; Appendix F indexes the screenshots, and the design document describes the tokens in full.

## 4.9 Benchmark design

Figure 4.5 shows how a benchmark task is run and judged. A task is a small starting repository and a prompt. For each run the repository is copied into a fresh temporary folder; the agent works in it in Auto mode (so nothing waits for a person) with a timeout; and a *hidden verifier*, which lives outside the copy and so cannot be read or edited by the agent, runs real assertions against the result.

![Figure 4.5: How a benchmark task is run and judged](../images/diagrams/benchmark-pipeline.svg)

Two properties keep the benchmark honest. First, the test suite checks every task in both directions: it must **fail on the untouched repository** (so doing nothing cannot pass) and **pass with the reference solution** (so a correct answer can pass). Second, the outcome has three values, not two. If the provider stalls or errors before the agent did anything, the run is recorded as **no result** and is not counted as a failure.

## 4.10 Security design

Security was designed in layers (Figure 4.6), and each layer is independent of the others. Chapter 7 analyses them in detail.

![Figure 4.6: Defence in depth](../images/diagrams/defence-in-depth.svg)
