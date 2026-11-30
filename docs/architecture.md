# Flint architecture

This note explains how Flint is built and why. It is written for someone reading the code for the first time, and as source material for the project report.

## 1. The problem

A coding agent is a loop: send the conversation to a model, run the tools the model asks for, feed the results back, and repeat until the model stops. Everything else is a harness around that loop: how tools are sandboxed, how a human stays in control, how the work is shown, and how the agent is measured.

Flint's goals, in order:

1. A person stays in control of what the agent does to their files.
2. The same interface works for different agents, including ones that already exist on the machine.
3. Every run can be replayed and measured.

## 2. Layers

```
Electron main process   window, folder picker, encrypted key storage, starts the server
        │
Next.js app             UI (React) and API routes; streams events with server-sent events
        │
@flint/core             everything that is not UI: no Next or Electron imports
```

`@flint/core` being free of UI imports is the most useful decision in the project. The benchmark runner imports it directly and runs headless, with no browser and no server. The app imports the same code, so what is measured is what ships.

## 3. One event stream

Every backend, whatever it is underneath, produces the same sequence of events:

| Event | Meaning |
|---|---|
| `session_start`, `user_message`, `done` | Session boundaries |
| `text_delta`, `thinking` | Streaming model output |
| `tool_call`, `tool_result` | A tool starting and finishing |
| `approval_request`, `approval_response` | The agent waiting for a human, and the answer |
| `blocked` | The deny-list stopped an action |
| `todo_update` | The agent's plan changed |
| `compacted` | Older messages were summarized |
| `usage`, `error` | Tokens and cost (as increments), and failures |

The UI is a pure function of this stream (`reduce.ts`). A session log is the same stream written to a JSON Lines file, so **replay is just reading the file back through the same reducer**. No model is called, so replay is free and always faithful.

## 3b. Three kinds of backend

| Backend | How it runs | Where permissions are decided |
|---|---|---|
| Flint native | Vercel AI SDK `streamText` with Flint's own tools | Flint's gate, before each tool |
| Claude Code | Spawns the installed `claude` CLI, stream-json over stdio | The CLI asks; Flint answers through the same gate |
| OpenCode | Starts `opencode serve` on a random localhost port behind a random password | OpenCode is forced to ask for edits and commands; Flint answers |

The two CLI adapters let Flint use agents the user already has, with no API key, because each CLI keeps its own login. Flint never reads their credential files. Findings from probing both CLIs are in `adapter-findings.md`.

## 4. Permissions

One gate (`permissions.ts`) is shared by all three backends.

1. **Deny-list.** Command patterns that are never allowed in any mode (force push, recursive delete of a root or home folder, formatting a drive, piping a download into a shell). The check is on the command text, so it stops the obvious cases but is not a sandbox.
2. **Mode.** Ask: edits and commands wait for a person. Auto-edit: edits run, commands wait. Auto: nothing waits.
3. **Approval.** The agent's tool call awaits a promise held by an `ApprovalBroker`. The UI resolves it through a POST. Aborting a run denies everything still waiting, so no run can hang.

The **workspace jail** (`workspace.ts`) is separate and always on: any path that resolves outside the project folder, including through `..` or a symlink or junction, is refused.

Commands that delete or discard work get a press-and-hold button instead of a click.

## 5. Threat model

What Flint defends against:

- An agent, or a prompt injection it read, trying to touch files outside the project folder.
- An agent running a plainly destructive command.
- A web page in the user's browser calling Flint's local API to start an agent. In the desktop app the API requires a per-launch cookie that only the app window holds, rejects foreign origins, and rejects non-localhost hosts (which blocks DNS rebinding).
- Leaking API keys. They are encrypted with the user's Windows account and never sent back to the page.

What it does not defend against:

- A command that is destructive but not on the deny-list, or one that hides intent (an alias, an encoded script). The honest mitigation is Ask mode, where a person reads each command.
- Anything the user approves.
- Another program running as the same Windows user.

## 6. Context compaction

When a native run's input reaches 80% of the model's context window, the loop asks the model to summarize the middle of the conversation and continues with the task, the summary, and the last few messages. The cut never lands between a tool call and its result, because a provider rejects a result whose call is gone. Compaction is switchable (`--compaction on|off` in the benchmark) so its effect can be measured.

## 7. Evaluation

`bench/` gives each agent the same ten small tasks in a fresh copy of a small repository. A hidden verifier outside that copy runs real assertions and decides pass or fail. Two checks keep the benchmark honest, and both run in the normal test suite:

- every task **fails** on the untouched repository, so doing nothing cannot pass;
- every task **passes** with its reference solution, so a correct answer can pass.

The first version of the suite was too easy: an agent passed all ten, which cannot separate agents. The current tasks were chosen to need reasoning about edge cases (operator precedence, cache recency, concurrency limits, semantic-version ordering, listener lifetimes during an emit).

What a result does and does not show: ten tasks on one machine is a small sample, results from a free model are not a ranking of providers, and Claude Code and OpenCode run under their own system prompts and tools, so comparing them to the native loop compares whole products, not models.

## 8. Decisions and their costs

| Decision | Why | Cost |
|---|---|---|
| Core has no UI imports | Headless benchmark runs the shipped code | Two packages to keep in step |
| JSON Lines session log, no database | Append-only, trivially replayable, no native module to rebuild for Electron | Listing sessions reads each file |
| Server-sent events, not WebSockets | One-way stream plus ordinary POSTs for answers; reconnect replays by event id | Browsers limit concurrent streams per host |
| Drive CLIs as subprocesses | Works with the user's existing logins, no key handling | Depends on each CLI's undocumented flags; checked by tests on recorded output |
| Hand-written timeline, small markdown subset | Streaming text, tool cards and approvals are custom anyway | Tables and links in agent replies are shown as plain text |
| Electron without asar | The Next server runs as a child process and needs real files | A larger install folder |
