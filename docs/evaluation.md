# Evaluation

What was measured, how, and what it does and does not show. The full account, including every defect found, is Chapter 6 of the [thesis](thesis/06-testing-and-evaluation.md).

## Automated tests

**156 tests in 13 files** (about 12 seconds) and a strict type check of three projects.

| File | Tests | Covers |
|---|---|---|
| `permissions.test.ts` | 38 | Deny-list, mode matrix, the gate, git-internals protection |
| `reduce.test.ts` | 22 | The event reducer and the destructive-command test |
| `tasks.test.ts` | 21 | Every benchmark task fails untouched and passes with its solution |
| `adapters.test.ts` | 14 | Mappers on recorded real output |
| `tools.test.ts` | 12 | The seven tools on real files |
| `api-security.test.ts` | 10 | API guard, key route, shutdown route, session ids |
| `claude-code.test.ts` | 8 | The adapter against a fake program |
| `RichText.test.tsx` | 8 | Markdown rendering and its safety |
| `compaction.test.ts` | 6 | Context compaction |
| `opencode.test.ts` | 5 | The adapter against a fake server |
| `native.test.ts` | 5 | The native loop with a scripted model |
| `changes.test.ts` | 4 | Diff parsing and the git-config attack |
| `workspace.test.ts` | 3 | The folder boundary |

## Live runs

Both adapters were run against the real programs through Flint's gate, approve and deny paths, on a task of reading a file and writing a new one. Both completed correctly (6.5 to 10.1 seconds each). A session was also shown to continue after its server was stopped and restarted, and a leak check confirmed no server is left behind in either of two exit paths.

## Benchmark

Ten tasks; hidden tests decide pass or fail; the raw report of the complete run is in [`bench/results/`](../bench/results/2026-11-30-opencode-big-pickle.json).

![Benchmarks](images/screenshots/08-benchmarks.png)

| Run | Suite | Agent and model | Result |
|---|---|---|---|
| A | First (ten simpler tasks, since replaced) | OpenCode, `deepseek-v4.1-flash-free` | **10 of 10.** Median 4 tool calls, about 90,000 tokens, 10.5 s |
| B | Revised, interrupted | OpenCode, `deepseek-v4.1-flash-free` | 3 passed; 2 tasks produced no output for the 5-minute limit (**no result**); stopped |
| C | Revised, complete | OpenCode, `big-pickle` | **10 of 10.** Median 6.5 tool calls, 110,507 tokens, 28.7 s; 1,161,505 tokens and 5 min 15 s in total |

### What this shows

- The benchmark machinery works end to end on a real agent.
- A capable free model passes ten small tasks, including ones that need real reasoning, in under a minute each.
- Both suites are passed in full by the model they were run on, so **neither separates agents**.

### What it does not show

- **No comparison between agents.** Claude Code was not benchmarked (it costs subscription usage) and Flint's own loop was not benchmarked (it needs an API key).
- **No measurement of compaction.** The on-against-off experiment needs the native loop and tasks long enough to reach the context limit. Compaction is tested only with a scripted model.
- **Little statistical weight.** Ten tasks, one run each, two different free models, tasks written by the same person as their reference solutions, and token counts that include repeatedly re-read context.

### To make it informative

Harder, multi-file tasks (or a few real repository issues); several runs per task; agents that sometimes fail. The harness supports all three; what is missing is budget and time.

## Defects found

Eighteen real problems were found and fixed during development, from a missing tool mapping to leaked processes and a command-execution path through git configuration. They are listed with how each was found in [Table 6.2 of the thesis](thesis/06-testing-and-evaluation.md).
