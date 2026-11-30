# Appendix C. Benchmark tasks

Each task is a folder with `repo/` (the starting project), `prompt.txt` (what the agent is told), `verify.mjs` (the hidden checks) and `solution/` (a reference answer). The test suite proves each task fails on `repo/` and passes with `solution/` applied.

| Task | Kind | What the agent is asked to do | What the hidden checks look for |
|---|---|---|---|
| `callback-to-promise` | Refactor | Convert `readConfig` from callbacks to returning a promise, and make `getPort` async | A promise is returned; good, malformed and missing files behave correctly (rejections); callers still work |
| `debounce` | Implement | `debounce(fn, ms)` with a `cancel()` method | Called once with the last arguments after the delay; cancel drops a pending call |
| `emitter-once` | Extend, with existing tests | Add `once`, `off` and a return value to an event emitter, keeping existing tests passing | The existing tests still pass; one registration removed at a time; `off` works with a function given to `once`; changes made during an emit apply only to later emits; chaining |
| `expr-eval` | Implement | An arithmetic evaluator with precedence, right-associative power, unary minus, parentheses | Fifteen valid expressions (including `2^3^2` is 512 and `-2^2` is -4) and twelve invalid ones that must throw |
| `limiter-bug` | Fix | Repair `mapLimit`, an async concurrency limiter | Results in input order; exactly `limit` calls at once; no new item starts after a failure; `RangeError` for a bad limit; empty input |
| `lru-cache` | Implement | A least-recently-used cache class | Eviction order; `get` and `set` refresh recency; `has` does not; `set` chains; `keys()` order; invalid capacity throws; any value as a key |
| `merge-intervals` | Implement | Merge overlapping or touching intervals | Touching and contained intervals merge; input is not changed; returned pairs are new arrays; invalid pair throws |
| `parse-csv` | Implement | A CSV parser | Quoted commas, escaped quotes, quoted newlines, CRLF, empty fields, no extra row for a trailing newline |
| `rename-symbol` | Refactor | Rename a function across several files | No old name remains anywhere; the new name is exported; all callers still work |
| `semver-compare` | Implement | Semantic Versioning 2.0.0 comparison and sorting | The full ordering chain from the specification [18]; build metadata ignored; fourteen kinds of invalid input must throw; sorting does not change its input |

# Appendix D. Build, run and test

Requires Node.js 22 or newer and git. Developed and tested on Windows 11.

```bash
npm install                                      # install everything
npm run dev -w @flint/desktop                    # the interface in a browser: http://127.0.0.1:3210
npm run dev:electron -w @flint/desktop           # the same inside the desktop window
npm run start:desktop -w @flint/desktop          # production build, then the desktop window
npm test                                         # all 156 tests
npm run typecheck                                # strict type check of all three projects
npm run dist -w @flint/desktop                   # Windows installer in apps/desktop/dist
npm run dist:dir -w @flint/desktop               # unpacked application
npm run bench -- --backends opencode --opencode-model opencode/big-pickle
npm run docs:pdf                                 # rebuild the PDFs in docs/pdf
```

Manual checks that use real agents are in `packages/core/scripts`: `smoke.mts` (an approve or deny run through a real adapter), `restart-check.mts` (a session surviving a server restart) and `leak-check.mts` (no server left behind). They spend a little real quota and are not part of `npm test`.

# Appendix E. Repository layout

```
flint/
├─ README.md                 overview, screenshots, how to run
├─ package.json              workspaces and scripts
├─ packages/core/            the library (no interface code)
│  ├─ src/                   events, permissions, tools, backends, log
│  ├─ test-fixtures/         recorded real output and two fake agents
│  └─ scripts/               manual checks with real agents
├─ apps/desktop/             Next.js application and Electron shell
│  ├─ src/app/               pages and API routes
│  ├─ src/components/        interface components
│  ├─ src/lib/               reducer, preferences, live-session hook
│  ├─ src/server/            session registry, API guard, git changes
│  └─ electron/              main process and preload script
├─ bench/                    ten tasks, the runner, and saved results
├─ tools/                    documentation build script
└─ docs/
   ├─ architecture.md  security.md  design.md  evaluation.md
   ├─ user-guide.md    development.md  reference.md  adapter-findings.md
   ├─ thesis/                the thesis in chapters
   ├─ pdf/                   built PDFs
   └─ images/                screenshots and diagrams
```

# Appendix F. Figure and screenshot index

| Figure | File | Shows |
|---|---|---|
| 4.1 | `images/diagrams/architecture-overview.svg` | System architecture |
| 4.2 | `images/diagrams/backends.svg` | Three backends, one interface |
| 4.3 | `images/diagrams/permission-gate.svg` | How the permission gate decides |
| 4.4 | `images/diagrams/approval-sequence.svg` | Life of one approval |
| 4.5 | `images/diagrams/benchmark-pipeline.svg` | How a task is run and judged |
| 4.6, 7.1 | `images/diagrams/defence-in-depth.svg` | The four lines of defence |
| 5.1 | `images/screenshots/01-launch.png` | Launch screen |
| 5.2 | `images/screenshots/03-approval.png` | An approval waiting |
| 5.3 | `images/screenshots/02-session.png` | A finished session with its diff |
| 5.4 | `images/screenshots/04-replay.png` | Replay |
| 5.5 | `images/screenshots/05-settings.png` | Providers and settings |
| 5.6 | `images/screenshots/06-light-theme.png` | Light theme |
| 5.7 | `images/screenshots/07-command-palette.png` | Command palette |
| 6.1 | `images/screenshots/08-benchmarks.png` | Benchmarks, showing Run C |

The screenshots were captured from the running desktop application, in a session where OpenCode added cursor pagination to a function in a small demonstration project.

# Appendix G. Glossary

| Term | Meaning |
|---|---|
| **Agent** | A program in which a language model chooses tools to call in a loop |
| **Adapter** | Code that drives an existing agent and turns its output into Flint's events |
| **Approval** | A person's answer to an agent's request to act: once, always, or deny |
| **Backend** | Anything that implements `AgentBackend`: the native loop or an adapter |
| **Compaction** | Summarizing older messages to stay inside a model's context window |
| **Deny-list** | A fixed list of commands refused in every permission mode |
| **Event** | One item in the stream every backend produces (Appendix A) |
| **Gate** | The single function that decides whether an action may run |
| **Harness** | The software around a model loop that makes it safe, visible and measurable |
| **Hidden verifier** | Tests an agent cannot see that decide whether a benchmark task passed |
| **JSON Lines** | A file format with one JSON object per line |
| **No result** | A benchmark outcome for a run where the provider failed before the agent started |
| **Replay** | Re-displaying a finished session from its log without calling a model |
| **Server-sent events** | A web standard for a one-way stream from server to browser |
| **Spike** | A throw-away experiment to learn how something behaves before designing around it |
| **Workspace jail** | The rule that tools may only touch the project folder |
