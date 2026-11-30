# Flint

An agentic coding harness for the desktop. Flint runs a coding agent against a project folder, streams what it does into a calm, keyboard-first interface, and asks before it changes anything.

It works with the coding agents already on your machine (Claude Code and OpenCode, with no API key needed) and has its own agent loop that talks to the Anthropic or OpenAI API directly.

## What it does

- **Runs the agents you already have.** Flint finds Claude Code and OpenCode on your PATH and drives them as they are. Each keeps its own login. Flint never reads their credential files.
- **Has its own agent loop.** Seven tools (read, write, edit, list, search, shell, plan) behind a permission gate, on the Vercel AI SDK, with optional context compaction.
- **Asks before it acts.** Three permission modes (Ask, Auto-edit, Auto). Destructive commands need a press-and-hold. A deny-list blocks things like `git push --force` and `rm -rf /` in every mode.
- **Shows its work.** A live timeline, a git diff of what changed, and a replay of any past session from its log.
- **Measures itself.** A benchmark gives every agent the same ten small tasks and lets hidden tests decide who passed.

## How it fits together

```
 Electron window ── loads ──> Next.js app (App Router)
                                 │  API routes + server-sent events
                                 ▼
                          @flint/core  (no Next or Electron imports)
          ┌──────────────────────┼───────────────────────┐
   native loop            Claude Code adapter      OpenCode adapter
   (AI SDK + tools)       (stdio, stream-json)     (local HTTP + SSE)
          └──────────────┬───────┴───────────────────────┘
                 one normalized event stream
                 ┌───────┴────────┐
          timeline / diff      JSONL session log ──> replay, benchmarks
```

Every backend emits the same events (`text_delta`, `tool_call`, `approval_request`, `usage`, `done`, and so on). The UI renders only those events, so it does not care which agent is running. The permission gate is shared too: the native loop calls it before each tool, and the adapters call it when a CLI asks for permission.

| Folder | What is in it |
|---|---|
| `packages/core` | Event schema, workspace sandbox, permission gate, tools, native loop, compaction, CLI adapters, provider detection, session log |
| `apps/desktop` | Next.js app (UI and API routes) and the Electron shell |
| `bench` | Ten benchmark tasks and the runner |
| `docs` | `architecture.md` (design and trade-offs) and `adapter-findings.md` (what the two CLIs do) |

## Run it

Needs Node 22 or newer. Developed and tested on Windows 11.

```bash
npm install
npm run dev -w @flint/desktop            # the app in a browser at http://127.0.0.1:3210
npm run dev:electron -w @flint/desktop   # the same, inside the desktop window
npm run start:desktop -w @flint/desktop  # production build, then the desktop window
npm run dist -w @flint/desktop           # Windows installer in apps/desktop/dist
npm run dist:dir -w @flint/desktop       # unpacked app (apps/desktop/dist/win-unpacked/Flint.exe)
npm test                                 # all tests
npm run typecheck                        # core, bench and app
```

## Safety model

- The agent can only touch the project folder. Paths that resolve outside it, including through symlinks, are refused.
- The local API only answers requests from the app window. In the desktop app it requires a per-launch cookie, rejects other origins, and rejects non-localhost hosts, so a web page you visit cannot start an agent.
- API keys for the native loop are encrypted with your Windows account (Electron `safeStorage`) and are never sent back to the page.
- The deny-list matches command text. It stops the obvious dangerous commands, but it is not a sandbox. Do not run agents on a folder you cannot afford to lose.

## Benchmark

```bash
npm run bench -- --backends opencode --opencode-model opencode/deepseek-v4.1-flash-free
npm run bench -- --backends native-anthropic --compaction off   # needs ANTHROPIC_API_KEY
```

Each task runs in a fresh copy of a small repository. A hidden verifier outside that copy decides pass or fail. The ten tasks need real reasoning: operator precedence, LRU cache semantics, a concurrency limiter, semantic-version ordering, and event-emitter edge cases, among others. A run where the provider stalls before the agent does anything is reported as "no result" and is not counted as a failure. The tests in `bench/src/tasks.test.ts` check that every task fails untouched and passes with its reference solution. Claude Code runs use your subscription, so start with `--tasks clamp,slugify` to see the cost. Results appear under Benchmarks in the app.

## Known limits

- Only Windows has been tested. The code avoids Windows-only assumptions but macOS and Linux are unverified.
- The installer is unsigned, so Windows SmartScreen will warn when it is run. macOS and Linux builds are not configured.
- Codex CLI and Gemini CLI are detected but have no adapter yet.
- Compaction shortens messages within one run. The next run starts from the full history.
- The native loop has been verified against a scripted model, not against a live Anthropic or OpenAI key.
