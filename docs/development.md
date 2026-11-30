# Development guide

How to build, run, test, change and package Flint.

## Prerequisites

- **Node.js 22 or newer** and npm
- **git**
- Optional, for the agents: [Claude Code](https://www.anthropic.com/claude-code) and/or [OpenCode](https://opencode.ai) installed and signed in. Flint finds them on the `PATH`.

Developed and tested on Windows 11. The code avoids Windows-only assumptions, but other systems are untested.

## Setup

```bash
git clone https://github.com/Praneetha1844/flint.git
cd flint
npm install
```

The repository is an npm workspace: `packages/core`, `apps/desktop` and `bench`.

## Running

| Command | What it does |
|---|---|
| `npm run dev -w @flint/desktop` | Next.js development server on `http://127.0.0.1:3210`, for use in a browser. API keys saved here stay in memory only |
| `npm run dev:electron -w @flint/desktop` | The same, inside the desktop window, with hot reload |
| `npm run start:desktop -w @flint/desktop` | Production build, then the desktop window |
| `npm run build:app -w @flint/desktop` | Production build only (output in `apps/desktop/.next/standalone`) |

If the development server reloads in a loop in your browser, a page-styling browser extension (such as a dark-mode extension) may be the cause. Disable it for `127.0.0.1`, or use the production build.

## Testing

```bash
npm test               # 156 tests, about 12 seconds
npm run typecheck      # strict type check of core, bench and the app
```

Tests are written with Vitest and live beside the code (`*.test.ts` and `*.test.tsx`). `bench/tasks/**` is excluded from the run: those folders are sample projects that are test *subjects*.

| Kind | Where | Notes |
|---|---|---|
| Unit | `packages/core/src/*.test.ts`, `apps/desktop/src/lib/*.test.ts` | No processes |
| Fake-process adapter tests | `claude-code.test.ts`, `opencode.test.ts` | Use `packages/core/test-fixtures/fake-claude.mjs` and `fake-opencode.mjs` |
| Recorded-output tests | `adapters.test.ts` | Replay `test-fixtures/*.jsonl` |
| Benchmark fairness | `bench/src/tasks.test.ts` | Every task fails untouched, passes with its solution |

### Checks with real agents

These spend a little real quota and are never run by `npm test`. Run them with `npx tsx`:

```bash
npx tsx packages/core/scripts/smoke.mts opencode once       # approve path through the OpenCode adapter
npx tsx packages/core/scripts/smoke.mts claude-code deny    # deny path through the Claude Code adapter
npx tsx packages/core/scripts/restart-check.mts             # a session survives its server restarting
npx tsx packages/core/scripts/leak-check.mts                # no opencode server left behind
```

## Benchmark

```bash
npm run bench -- --backends opencode --opencode-model opencode/big-pickle
npm run bench -- --backends claude-code --tasks lru-cache,semver-compare
npm run bench -- --backends native-anthropic --compaction off        # needs ANTHROPIC_API_KEY
```

Options: `--backends` (comma-separated: `claude-code`, `opencode`, `native-anthropic`, `native-openai`), `--tasks`, `--opencode-model provider/model`, `--native-model`, `--compaction on|off` (native only), `--timeout-min` (default 5), `--keep` (keep the temporary workspaces). Results are written to the data folder's `bench/latest.json` after every task. A copy of a real report is in `bench/results/`.

Claude Code runs use your subscription and cost roughly $0.15 to $0.40 per task.

## Packaging

```bash
npm run dist -w @flint/desktop        # NSIS installer in apps/desktop/dist
npm run dist:dir -w @flint/desktop    # unpacked app: apps/desktop/dist/win-unpacked/Flint.exe
```

Notes from building it:

- The AI packages are bundled rather than marked external. With them external, Next's standalone output uses symbolic links, and Windows refuses to create those without developer mode.
- The app is not packed into an `asar` archive. The Next server runs as a child process and needs real files and a real working folder.
- The installer is not code-signed, so Windows SmartScreen warns on first run.

## Documentation PDFs

```bash
npm run docs:pdf       # rebuilds docs/pdf/*.pdf from the Markdown
```

The script (`tools/build-docs.cjs`) renders the Markdown to HTML and prints it to PDF with Electron's built-in printer, so no extra software is needed.

## Where things are

See [`architecture.md`](architecture.md) for the design, and the repository layout in the thesis appendix. In short:

| To change… | Look in… |
|---|---|
| What an agent may do | `packages/core/src/permissions.ts`, `workspace.ts` |
| A tool | `packages/core/src/tools.ts` |
| The native loop | `packages/core/src/native.ts`, `compaction.ts` |
| How Claude Code or OpenCode is driven | `claude-code.ts`, `opencode.ts` |
| The events | `packages/core/src/events.ts` (then the reducer in `apps/desktop/src/lib/reduce.ts`) |
| The screens | `apps/desktop/src/components/`, styles in `src/app/globals.css` |
| The API | `apps/desktop/src/app/api/` and the guard in `src/server/guard.ts` |
| The desktop shell | `apps/desktop/electron/main.cjs` |
| A benchmark task | `bench/tasks/<name>/` |

## Recipes

### Add a backend

1. Create `packages/core/src/<name>.ts` exporting a function that returns an `AgentBackend`.
2. Produce only `FlintEvent`s. Ask `createGate` for every action that changes something, so the permission rules apply.
3. Add it to `createBackend` in `backends.ts` and to the choices in the API routes and `ProviderCards.tsx`.
4. Test it against a fake program (copy the pattern in `fake-claude.mjs`), and record one real run as a fixture for the mapper.

The interface needs no change: it only renders events.

### Add a tool to the native loop

Add it to `createTools` in `tools.ts` with a zod schema, route it through `guarded(...)`, and add its name to the right set in `permissions.ts` (`READ_ONLY` or `EDITS`) so the mode rules know what it is. Add a test in `tools.test.ts`.

### Add a benchmark task

Create `bench/tasks/<name>/` with `repo/` (include a `package.json` with `"type": "module"`), `prompt.txt`, `verify.mjs` (use `../_lib.mjs`) and `solution/`. Run `npm test`: the fairness test checks that the task fails untouched and passes with its solution. If you add or remove a task, update the count in `bench/src/tasks.test.ts`.

## Conventions

- TypeScript strict mode; no `any` except where third-party data is parsed, and there it is checked where read.
- Comments explain *why*. A shortcut with a known limit says so (`shortcut: …`) and says when to upgrade it.
- Anything that affects safety has a test that fails if the protection is removed.
- Commit messages are plain sentences describing the change and why.
