# Architecture

How Flint is built and why. This is the short version; the thesis has the full design (Chapter 4) and implementation (Chapter 5).

## The problem

A coding agent is a loop: send the conversation to a model, run the tools it asks for, feed the results back, repeat. Everything else is a *harness* around that loop: how tools are sandboxed, how a human stays in control, how the work is shown, and how the agent is measured.

Flint's goals, in order:

1. A person stays in control of what the agent does to their files.
2. The same interface works for different agents, including ones that already exist on the machine.
3. Every run can be replayed and measured.

## Layers

![System architecture](images/diagrams/architecture-overview.svg)

| Layer | Responsibility |
|---|---|
| **Electron shell** | The window, the native folder picker, encrypted key storage; starts the server and locks it down |
| **Next.js app** | The interface and the HTTP routes: start sessions, stream events, answer approvals |
| **`@flint/core`** | Everything that is not interface: events, the permission gate, tools, backends, the session log |

`@flint/core` having **no interface imports** is the most useful decision in the project. The benchmark runner and the manual live scripts import it directly, with no browser and no server, so what is measured is exactly what ships.

## One event stream

Every backend, whatever is underneath, produces the same events:

| Event | Meaning |
|---|---|
| `session_start`, `user_message`, `done` | Session boundaries |
| `text_delta`, `thinking` | Streaming model output |
| `tool_call`, `tool_result` | A tool starting and finishing |
| `approval_request`, `approval_response` | The agent waiting for a person, and the answer |
| `blocked` | The deny-list stopped an action |
| `todo_update` | The plan changed |
| `compacted` | Older messages were summarized |
| `usage`, `error` | Tokens and cost (as increments), and failures |

The interface is a pure function of this stream (`apps/desktop/src/lib/reduce.ts`). A session log is the same stream written to a JSON Lines file, so **replay is reading the file back through the same reducer**. No model is called, so replay is free and always faithful. The full schema is in [`reference.md`](reference.md).

## Three backends

![Three backends](images/diagrams/backends.svg)

| Backend | How it runs | Where permissions are decided |
|---|---|---|
| **Flint native** | Vercel AI SDK `streamText` with Flint's own tools | Flint's gate, before each tool |
| **Claude Code** | Starts the installed `claude` program; JSON lines over stdio | The program asks; Flint answers through the same gate |
| **OpenCode** | Starts `opencode serve` on a random localhost port behind a random password | OpenCode is forced to ask for edits and commands; Flint answers |

The two adapters let Flint use agents the user already has with no API key, because each keeps its own login. Flint never reads their credential files. What the two programs do, including the undocumented parts, is in [`adapter-findings.md`](adapter-findings.md).

## Permissions

One gate is shared by all three backends.

![How the permission gate decides](images/diagrams/permission-gate.svg)

1. **Deny-list.** Command patterns that are never allowed in any mode (force push, recursive delete of a root or home folder, formatting a drive, piping a download into a shell), plus any edit under `.git`.
2. **Mode.** Ask: edits and commands wait for a person. Auto-edit: edits run, commands wait. Auto: nothing waits.
3. **Approval.** The tool call awaits a promise held by an `ApprovalBroker`. The interface resolves it through a POST. Aborting a run denies everything still waiting, so no run can hang.

The **workspace jail** is separate and always on: any path that resolves outside the project folder, including through a symlink or junction, is refused. Commands that delete or discard work get a press-and-hold button instead of a click.

![Life of one approval](images/diagrams/approval-sequence.svg)

## Context compaction

When a native run's input reaches 80% of the model's context window, the loop asks the model to summarize the middle of the conversation and continues with the task, the summary and the last few messages. The cut never lands between a tool call and its result, because a provider rejects a result whose call is gone. Compaction is switchable (`--compaction on|off` in the benchmark) so its effect can be measured.

## Evaluation

`bench/` gives each agent the same ten small tasks in a fresh copy of a small repository; a hidden verifier outside that copy decides pass or fail.

![Benchmark pipeline](images/diagrams/benchmark-pipeline.svg)

Two checks keep it honest, both in the normal test suite: every task **fails** on the untouched repository, and **passes** with its reference solution. A run where the provider stalls before the agent starts is recorded as *no result*, not as a failure. Results and their limits are in [`evaluation.md`](evaluation.md).

## Decisions and their costs

| Decision | Why | Cost |
|---|---|---|
| Core has no interface imports | The headless benchmark runs the shipped code | Two packages to keep in step |
| JSON Lines log, no database | Append-only, replayable, no native module to rebuild for Electron | Listing sessions reads each file |
| Server-sent events, not WebSockets | One-way stream plus ordinary POSTs for answers; resume by event id | Browsers limit concurrent streams per host |
| Drive CLIs as subprocesses | Uses existing logins; no key handling | Depends on each program's undocumented behaviour; checked by tests on recorded output and fakes |
| Hand-built timeline | Streaming text, tool cards and approvals are custom anyway | More code than a chat library |
| Electron without `asar` | The Next server runs as a child process and needs real files | A larger install folder |
| `killTree` waits for `taskkill` | A script that exits straight after `dispose()` must not leave a process behind | A short blocking call |

## Security

See [`security.md`](security.md).
