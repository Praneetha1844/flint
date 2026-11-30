# Reference

Two interfaces are described here: the **event schema** that every backend produces, and the **HTTP API** that the application's interface uses. Both are defined in code (`packages/core/src/events.ts` and `apps/desktop/src/app/api/`); this document is the readable summary.

## Event schema

Every backend produces a stream of `FlintEvent` values. Each is a JSON object with a `type` field. When written to a session log, a `ts` field (milliseconds since the Unix epoch) is added.

| `type` | Fields | Meaning |
|---|---|---|
| `session_start` | `sessionId`, `backend`, `workspace`, `mode` | The first line of a session log |
| `user_message` | `text` | A prompt from the person |
| `text_delta` | `text` | A piece of the agent's reply; pieces are joined in order |
| `thinking` | `text` | A piece of the model's reasoning text, if the model shows it |
| `tool_call` | `id`, `name`, `input` | A tool starting. `name` is the backend's own tool name |
| `tool_result` | `id`, `output`, `isError?` | The outcome of the tool call with the same `id` |
| `approval_request` | `id`, `tool`, `summary`, `detail?` | The agent is waiting. `tool` is a Flint tool name (`write_file`, `edit_file`, `bash`, …); `detail` is a plus-and-minus preview of a change |
| `approval_response` | `id`, `decision` | `decision` is `once`, `always` or `deny` |
| `blocked` | `tool`, `summary`, `reason` | The deny-list refused an action, in any mode |
| `todo_update` | `todos` | The plan. Each item has `content` and `status` (`pending`, `in_progress` or `done`) |
| `compacted` | `summarizedMessages`, `tokensBefore` | Older messages were summarized to stay inside the context window |
| `usage` | `inputTokens`, `outputTokens`, `costUsd?` | An **increment**. Add up every `usage` event in a run |
| `error` | `message`, `retryable` | A failure |
| `done` | `reason` | `complete`, `aborted` or `error`. Always the last event of a run |

**Ordering guarantees.** A `tool_result` follows its `tool_call`. An `approval_response` follows its `approval_request`, which follows the `tool_call` it is about. A run always ends with exactly one `done`.

**Session log.** One file per session, `<session id>.jsonl`, in the sessions folder of the data directory. One event per line, appended as it happens.

## HTTP API

The API is served by the Next.js application on `127.0.0.1` and is meant only for the application's own window. In the desktop application every request must carry a per-launch cookie. Every route also rejects a `Host` that is not `127.0.0.1` or `localhost` and an `Origin` that names another host.

| Method and path | Purpose | Body or result |
|---|---|---|
| `GET /api/providers` | Which agents are installed, and which API keys are saved | `{ clis: [{id, label, found, version, hasAdapter}], keys: {anthropic, openai} }` |
| `POST /api/providers/test` | Send one short prompt through a backend | in: `{ choice, opencodeModel? }`; out: `{ ok, message, ms }` |
| `GET /api/sessions` | List sessions, newest first | `[{ id, backend, workspace, title, startedAt, status }]` |
| `POST /api/sessions` | Start a session | in: `{ choice, workspace, mode, prompt, opencodeModel?, nativeModel? }`; out: `{ id }` |
| `GET /api/sessions/{id}/events` | Stream events (server-sent events) | Resumes from `?from=` or the `Last-Event-ID` header; `404` if the session is not live |
| `POST /api/sessions/{id}/message` | Send a follow-up message | `{ prompt, mode? }` |
| `POST /api/sessions/{id}/approve` | Answer an approval | `{ id, decision }` |
| `POST /api/sessions/{id}/abort` | Stop the current run | |
| `GET /api/sessions/{id}/log` | The whole event log | `[FlintEvent & {ts}]` |
| `GET /api/sessions/{id}/changes` | The project's git changes | `{ isGit, files: [{path, status, added, removed, lines}] }` |
| `GET /api/settings/keys` | Which keys are saved (never the keys) | `{ anthropic, openai }` |
| `POST /api/settings/keys` | Receive a key into memory | Accepted only from the desktop shell's main process |
| `GET /api/bench` | The latest benchmark report | `{ report }` or `{ report: null }` |
| `POST /api/shutdown` | Stop sessions and agent processes | Desktop shell only |

`choice` is one of `claude-code`, `opencode`, `native-anthropic`, `native-openai`. `mode` is one of `ask`, `auto-edit`, `auto`. The `workspace` must be an existing folder.

**Session status** in a listing is `running`, `waiting` (an approval is pending), `done`, `error` or `interrupted` (the application closed before the run finished).
