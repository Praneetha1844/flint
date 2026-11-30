# Adapter spike findings

Measured on 2026-11-30 with Claude Code 2.1.332 and OpenCode 1.19.6 on Windows 11. Each spike ran the same task in a scratch workspace: read `hello.txt`, then write `upper.txt` with its content uppercased. Both adapters completed it and wrote the file.

## Claude Code (subprocess over stdio)

Command:

```
claude -p --input-format stream-json --output-format stream-json --verbose
  --include-partial-messages
  --permission-mode manual --permission-prompts host --permission-prompt-tool stdio
```

- **Input:** one JSON line per user turn: `{"type":"user","message":{"role":"user","content":"..."}}`.
- **Approvals:** the CLI emits `control_request` with `request.subtype = "can_use_tool"`. The request carries `tool_name`, `input`, `tool_use_id` and `permission_suggestions`. Flint replies with `{"type":"control_response","response":{"subtype":"success","request_id":"<id>","response":{"behavior":"allow"|"deny","updatedInput":<input>}}}`.
- `--permission-prompt-tool stdio` is missing from `--help` but works. Without it, `--permission-prompts host` denies silently and emits `system/permission_denied`.
- **Streaming events:** `system/init`, `stream_event` (`content_block_start`, `text_delta`, `input_json_delta`, `message_stop`), `assistant` (complete messages, `tool_use` blocks), `user` (`tool_result` blocks), `rate_limit_event`, `result/success` (cost, usage, `session_id`).
- **Cost note:** a trivial task cost about $0.16 because the user's global instructions, plugins and hooks load into context. Do **not** pass `--bare`: it skips keychain and OAuth, so the CLI would need `ANTHROPIC_API_KEY` and the no-key goal breaks. To trim context, try `--setting-sources` and `--strict-mcp-config` instead. This is untested.
- **Resume:** `--resume <session-id>`.

## OpenCode (HTTP server plus SSE)

Server: `opencode serve --port <n>`, with an optional `OPENCODE_CONFIG_CONTENT` env var holding JSON config. It prints `opencode server listening on http://127.0.0.1:<port>`. `GET /global/health` returns `{healthy,version}`.

- **Run a task:** `POST /session?directory=<abs path>` returns the session. `POST /session/{id}/prompt_async` takes `{model:{providerID,modelID}, parts:[{type:"text",text}]}` and returns an empty body.
- **Events:** `GET /event` (SSE). Observed types: `session.status` (busy or idle), `message.updated`, `message.part.updated`, `message.part.delta`, `session.diff`, `file.edited`, `permission.asked`, `permission.replied`, `session.error`, `session.idle`.
- **Approvals:** `permission.asked` carries `{id, sessionID, permission, patterns, metadata}`. The reply is `POST /permission/{id}/reply` with `{"reply":"once"|"always"|"reject","message?"}`.
- **Approvals are opt-in.** By default the `build` agent edits without asking. Flint must start the server with `OPENCODE_CONFIG_CONTENT='{"permission":{"edit":"ask","bash":"ask"}}'`. Verified: with it, `permission.asked` fires for the write.
- **Other useful routes:** `GET /session/{id}/todo`, `GET /session/{id}/diff`, `POST /session/{id}/abort`, `GET /provider`, `GET /agent`.
- **Readiness caveat:** `GET /provider` lists a provider as `connected` even when its stored key is invalid. The `anthropic` entry on this device returned 401 (`invalid x-api-key`) at prompt time. The Providers panel must send a tiny real probe prompt and show the result. It can't trust the connected list.
- **Security:** the server is unsecured by default. Flint binds it to 127.0.0.1 only, picks a random free port and sets `OPENCODE_SERVER_PASSWORD`.

## Consequences for the design

- The normalized event stream needs a `permission` pair (request and decision) and an `error` event with a retryable flag.
- Both CLIs expose token and cost totals, but only at run end (Claude Code `result`) or per assistant message (OpenCode `message.updated`). The `usage` event is therefore emitted per message or per run, not per delta.
- Claude Code gives whole `assistant` messages plus partial deltas, and OpenCode gives parts plus deltas. The adapters map both to `text_delta`, `tool_call` and `tool_result`.
- Flint stops only the processes it starts, tracked by PID or port. It never kills by image name.

## Verified through Flint's adapters (live, 2026-11-30)

Both adapters ran the read-then-write task with approvals answered by Flint, on both the approve and deny paths. The denied runs left no file and the CLI reported the refusal to the model.

- Claude Code on Windows exposes a separate `PowerShell` tool next to `Bash`. Both map to Flint's `bash` rules, so the deny-list covers them.
- OpenCode's password-protected local server works with HTTP basic auth (`opencode:<password>`).
- Flint stops OpenCode by killing its process tree by PID when the backend is disposed.
