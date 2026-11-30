# 6. Testing and evaluation

## 6.1 Strategy

Flint's riskiest parts are the ones that touch a person's files and processes, and the ones that depend on programs Flint does not control. The strategy follows from that. Each layer was checked in the cheapest way that could still catch real faults, and the layers above were then checked against real programs.

| Layer | What it checks | How |
|---|---|---|
| **Unit** | Pure logic: the deny-list, the mode matrix, path resolution, the event reducer, markdown rendering, compaction cut rules | Vitest, no processes |
| **Component** | The tools and the native loop | Real files in a temporary folder; a scripted fake model |
| **Adapter, replay** | The mappers from each agent's output to events | Recorded real output as fixtures |
| **Adapter, fake process** | The full adapter: starting a process, approvals, denial, abort, crash | Small fake programs that speak each agent's protocol |
| **Live** | The adapters against the real agents | Manual scripts that spend a little real quota; never part of `npm test` |
| **Interface** | The application as a person uses it | A browser, then the Electron window, then the packaged program |
| **Security** | Attacks reproduced as tests | Section 7 |
| **Benchmark** | The agents themselves | Section 6.7 |

## 6.2 Automated tests

The suite has **156 tests in 13 files** and runs in about twelve seconds. Table 6.1 shows what each file covers.

| File | Tests | Covers |
|---|---|---|
| `permissions.test.ts` | 38 | Twelve blocked and five allowed commands; the mode matrix; the gate (approve, deny, "always", cancel, blocked in Auto); git-internals protection |
| `reduce.test.ts` | 22 | Joining streamed text, pairing tool results, pending approvals, folding an answer into its tool call across several commands, plan updates, usage sums, the destructive-command test, the compaction note |
| `tasks.test.ts` | 21 | Every benchmark task fails untouched and passes with its reference solution |
| `adapters.test.ts` | 14 | The two mappers on recorded real output; edge cases; tool-name mapping |
| `tools.test.ts` | 12 | Each tool on real files; refusal outside the project; the shell's exit codes and timeout |
| `api-security.test.ts` | 10 | The API guard, the key route, shutdown route, and session-id validation |
| `claude-code.test.ts` | 8 | The Claude Code adapter against a fake program |
| `RichText.test.tsx` | 8 | Tables, nested lists, inline code in bold, code blocks, no raw HTML, safe links |
| `compaction.test.ts` | 6 | The cut rule; compaction on, off, and under the threshold |
| `opencode.test.ts` | 5 | The OpenCode adapter against a fake server |
| `native.test.ts` | 5 | The native loop with a scripted model: approve, deny, Auto with deny-list, model failure, session log |
| `changes.test.ts` | 4 | Diff parsing; the git-config attack |
| `workspace.test.ts` | 3 | Path jail, including a junction escape |

*Table 6.1: The automated tests.*

All of it runs on every change; the type checker (`tsc`, strict mode, three projects) runs with it. About 1,160 lines of test code accompany about 3,650 lines of source (core 1,171, application 2,334, benchmark runner 149).

## 6.3 Fakes that speak the real protocols

Two small programs in `packages/core/test-fixtures` stand in for the agents, so the adapters can be tested end to end for free and deterministically.

**`fake-claude.mjs`** reads JSON lines on its standard input like `claude -p` and plays a scenario chosen by the prompt text: ask to write a file, ask to write outside the project, ask to run a deny-listed command through the `PowerShell` tool, hang forever, or crash with a message. It logs everything it receives, so tests can assert on exactly what the adapter sent back.

**`fake-opencode.mjs`** is a small HTTP server that requires the same basic-auth password and implements just enough of the API: create a session, stream events, accept a prompt, ask for permission and wait for the reply, and (in the hang scenario) never finish and ignore abort.

The adapter tests cover, for Claude Code: the arguments and working directory; approval, denial and Auto mode; a write outside the project (denied without asking); a deny-listed command from the `PowerShell` tool; `--resume` on the second message; a crash with its message; and an abort of a stalled run. For OpenCode: approval and the detail shown; the password and working directory on every request; denial; an edit outside the project; and abort of a stalled provider. The hang scenario exposed a real defect (Table 6.2, row 9).

## 6.4 Recorded real output

Before any adapter existed, one task was run through each real program and the output was saved. After removing the local user name, three recordings became test fixtures: a Claude Code run, a Claude Code permission request, and an OpenCode run with an approved edit. The mapper tests replay them, so a change that breaks the mapping of real output fails a test.

## 6.5 Live verification

The adapters were run against the real programs, through Flint's gate, on both the approve and the deny path. The task was the one from the spikes: read a file, then create a second file with its contents in upper case.

| Backend | Path | Result | Time |
|---|---|---|---|
| OpenCode (free model) | approve | Edit asked and approved through the gate; file created with the right content; three usage events; ended `done` | 7.6 s |
| OpenCode | deny | Edit asked and denied; no file; the model said it had not created the file because the write was denied | 6.5 s |
| Claude Code | approve | `Write` asked and approved; file created; 137,874 input tokens (almost all cached context), 267 output, reported cost $0.1536 | 9.6 s |
| Claude Code | deny | A `PowerShell` command asked and denied; no file; reported cost $0.1600 | 10.1 s |
| OpenCode | restart | A session continued after its server was stopped and restarted: asked for a codeword it had read before the restart, it answered correctly without re-reading the file | n/a |
| OpenCode | leak check | A run, `dispose()` and immediate process exit; and a run with immediate exit and no `dispose()`. Zero servers remained in both cases | n/a |

*Table 6.2a: Live adapter runs.*

The Claude Code runs show how much context a real session carries: the roughly 138,000 input tokens for a two-step task are the program's own system prompt and the developer's configured tools and instructions, read from cache. This is why the benchmark reports tokens as a measure of *work through the model*, and why they should not be compared across different programs without care (Section 6.7).

### The application

The interface was then exercised as a person would use it, first in a browser against the development server, then in the Electron window, then in the packaged program.

- **Browser:** a real OpenCode session on a small repository: start, read, an approval answered by click, an approval answered by pressing Y, the diff appearing, replay, settings and the light theme.
- **Electron window:** the bridge exposes only `pickFolder` and `saveKey`; the page has no `require` and no `process`; a request without the cookie gets 403, as does one with a foreign Origin; a saved key is ciphertext on disk and is refused from the page; an unknown provider is refused.
- **Packaged program:** `Flint.exe` was launched, its window found, its four agents detected, its API confirmed locked, and, on closing the window, neither the server nor the application remained.
- **Screenshots:** every figure in this report was captured from the running application, from a real session on a demonstration project (Figures 5.1 to 5.7).

## 6.6 Defects found and fixed

Testing found a steady stream of real problems. The table lists them with how each was found, because *how* a defect is found says as much about the process as the defect.

| # | Defect | How it was found | Fix and check |
|---|---|---|---|
| 1 | Claude Code on Windows has a separate `PowerShell` tool, which the first permission mapping did not recognize, so the deny-list would not have applied to it | The live deny run asked about an unexpected tool | Both shell tools map to Flint's shell rules; a test checks that a deny-listed command is blocked through either |
| 2 | The `--bare` flag looked like a way to reduce Claude Code's startup context but never reads the stored login, which would have forced an API key | Reading the flag's help text before using it | Not used; recorded in the findings document |
| 3 | The first test runner version had security advisories (two of them critical) in a development tool | `npm audit` after installing | Upgraded; the audit reports no vulnerabilities in the runtime dependencies |
| 4 | Paths in search results used backslashes while the folder listing used slashes | A failing test | One forward-slash style everywhere |
| 5 | Pressing Start before detection finished failed with "no agent available" | Driving the real interface | Start waits for detection; detection results are cached for 20 s |
| 6 | The approval card showed OpenCode's raw diff header lines (`Index:`, `=====`) | A screenshot of a real approval | The header lines are filtered |
| 7 | Tool cards showed long absolute paths | The same session | Paths inside the project are shown relative to it |
| 8 | **Orphaned `opencode serve` processes.** Nine servers were left running after repeated test runs | Listing processes after the benchmark and spike runs | The kill function now waits for `taskkill` to finish; an exit hook covers crashes; idle sessions release their process after five minutes; a leak check verifies both cases. The orphans were identified by Flint's exact launch arguments and stopped by process id, not by name |
| 9 | A run could not be aborted if the provider stalled and never reported idle | The fake-server test for a hung provider | After an abort the adapter waits a bounded time and then stops listening |
| 10 | **A command could be run without approval through git configuration.** An agent that can edit `.git/config` could plant a command (`core.fsmonitor`) that Flint's own Changes panel would then run | A deliberate security review of every place Flint runs a process | Edits under `.git` are blocked in every mode; Flint's git calls disable the setting; a test plants the command and checks that plain `git status` runs it and Flint's call does not (Section 7.4) |
| 11 | `next build` standalone output uses symbolic links, which Windows refuses to create without developer mode, so packaging failed | The first packaging attempt | The AI packages are bundled instead of externalized |
| 12 | The markdown renderer flattened nested lists, showed tables as one line of pipes, and did not render inline code inside bold text | Recreating a real, long session in the interface | Replaced by `react-markdown`; eight rendering tests, including that raw HTML and `javascript:` links cannot render |
| 13 | Every command appeared twice (in its card and again in the approval line), and a duration wrapped onto two lines | The same session | An answered approval is folded into its tool call; durations do not wrap |
| 14 | The mode switch showed "Auto-edit" on two lines | A screenshot taken for this report | The buttons do not wrap |
| 15 | A stray test-reporter output file was committed with the local user name inside it | A scan for personal data before publishing | Removed from the history of the unpublished branch; the folder is ignored |
| 16 | The first benchmark suite was passed 10 of 10 by a free model, so it could not tell agents apart | The first benchmark run | The six easiest tasks were replaced (see below, where the revised suite is also found to be passed in full) |
| 17 | A stalled provider produced runs that looked like agent failures | The second benchmark run | A third outcome, "no result", not counted as failure |
| 18 | The development server entered a reload loop in a browser that has an extension rewriting page styles | Opening the Benchmarks page | Seen only in development mode, in a browser with that extension; the cause was not isolated. The production build behaves correctly and was used for all verification. Not changed in code |

*Table 6.2: Defects found, how, and how they were fixed.*

Three of these deserve a comment on method. Items 1, 8 and 10 were found only because the work *ran real programs and looked*: a mock would have passed all three. Item 10 was found by asking, of every place Flint starts a process or touches a path, what an agent could do to influence it, rather than by waiting for a symptom. And items 12 and 13 were found only by using a real, long session as test data.

## 6.7 Benchmark

### Method

Ten tasks, each a small starting repository with a prompt, a hidden verifier and a reference solution (Appendix C). The test suite proves each task fails untouched and passes with its reference solution. Each run copies the repository to a fresh folder, runs the agent in Auto mode with a timeout, counts tool calls, tokens and cost from the events, and runs the verifier. A run where the agent never started because the provider stalled or failed is recorded as *no result*, not as a failure.

Only **OpenCode with free models** was benchmarked, because Claude Code costs money on the developer's subscription and Flint's own loop needs an API key, neither of which was available for this purpose. The results below are therefore a check of the benchmark itself, not a comparison between agents.

### Run A: the first suite

The first suite (ten simpler tasks: `average-empty`, `callback-to-promise`, `clamp`, `debounce`, `extract-helper`, `id-counter`, `parse-csv`, `range-bug`, `rename-symbol`, `slugify`) was run on OpenCode with the free model `deepseek-v4.1-flash-free`.

**Result: 10 of 10 passed.** Median 4 tool calls, about 90,000 tokens and 10.5 seconds per task; the slowest task (`parse-csv`) took 9 tool calls, about 190,000 tokens and 27.7 seconds.

A suite that a free model passes completely cannot distinguish a good agent from a better one. Six tasks were therefore replaced with harder ones (`expr-eval`, `lru-cache`, `limiter-bug`, `merge-intervals`, `emitter-once`, `semver-compare`) that need reasoning about precedence, recency, concurrency, version-ordering rules and listener lifetimes.

### Run B: the revised suite, interrupted

The first attempt on the revised suite with the same model passed `callback-to-promise` (7 tool calls, about 109,000 tokens, 13.0 s), `debounce` (4 calls, about 90,000 tokens, 10.3 s) and `emitter-once` (3 calls, about 36,000 tokens, but 300 s because the provider was slow). Then `expr-eval` and `limiter-bug` produced **no output at all for the full five-minute limit** (zero tool calls, zero tokens). Continuing would have taken another half hour, so the run was stopped.

This run is why the "no result" outcome exists: these two tasks say something about the provider and nothing about the agent. It also exposed that a run could overrun its time limit (item 9 in Table 6.2).

### Run C: the revised suite, complete

The same revised suite was run on a different free model, `big-pickle`, through OpenCode, with a six-minute limit per task.

| Task | Result | Tool calls | Tokens | Time (s) |
|---|---|---|---|---|
| `callback-to-promise` | pass | 7 | 125,652 | 25.0 |
| `debounce` | pass | 5 | 88,613 | 21.7 |
| `emitter-once` | pass | 11 | 163,116 | 46.3 |
| `expr-eval` | pass | 7 | 142,453 | 46.7 |
| `limiter-bug` | pass | 7 | 113,938 | 33.3 |
| `lru-cache` | pass | 5 | 108,284 | 30.1 |
| `merge-intervals` | pass | 6 | 89,727 | 25.5 |
| `parse-csv` | pass | 6 | 108,708 | 27.4 |
| `rename-symbol` | pass | 11 | 110,078 | 26.1 |
| `semver-compare` | pass | 5 | 110,936 | 32.5 |

*Table 6.3: Run C. The full report is in `bench/results/`.*

**Result: 10 of 10 passed.** Median 6.5 tool calls (range 5 to 11), 110,507 tokens and 28.7 seconds; 1,161,505 tokens and 5 minutes 15 seconds in total. Figure 6.1 shows the Benchmarks screen with this report.

![Figure 6.1: The Benchmarks screen showing Run C](../images/screenshots/08-benchmarks.png)

### What this does and does not show

**It shows** that the benchmark machinery works end to end on a real agent: copying, running through the same backend factory the application uses, counting, hidden verification, three-valued outcomes, partial saving, and display. It shows that a capable free model passes ten small tasks, including ones needing real reasoning, in under a minute each, and it quantifies the work (about a million tokens, a few minutes).

**It does not show** how agents compare. Both suites were passed in full by the model they were run on, so neither separates agents at the top; only a model that fails some of the tasks would produce differences to analyse. Claude Code and Flint's own loop were not benchmarked, so there is no comparison between a native loop and an adapter, and the planned experiment on context compaction (on against off) was not run, because it needs a native-loop API key and tasks long enough to reach the context limit. Compaction is tested only with a scripted model.

**Threats to validity.** Ten tasks, one run each, so run-to-run variance is unknown (the same task, `emitter-once`, took 300 s in Run B and 46 s in Run C, though the first was a provider-load effect); two different free models, whose provider load changed between runs; tasks and reference solutions written by the same person; token counts that include repeatedly re-read context, and so measure model work rather than information used, and are not comparable across programs.

### What would make the benchmark informative

Tasks that need several files and a longer investigation (or a few real repository issues in the style of SWE-bench [4]); several runs per task to estimate variance; and agents that sometimes fail. The harness already supports all three; what is missing is cost and time.

## 6.8 Resource observations

| Measure | Value |
|---|---|
| Detecting four agents | about 1.5 seconds |
| Test suite | 156 tests, about 12 seconds |
| Production server bundle | about 40 MB |
| Windows installer | about 211 MB |
| A real 41-second OpenCode session | 501 events logged; about 113,000 tokens counted by the agent |

The event count shows why replay is built on the log and a reducer rather than on stored screens: a short session already produces hundreds of events, mostly small text pieces, and the reducer joins them back into a few blocks. Startup time and memory use were not measured.
