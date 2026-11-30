# 8. Results and discussion

## 8.1 Objectives against results

| # | Objective | Outcome | Evidence |
|---|---|---|---|
| O1 | One event model any backend can produce and any interface can render | **Met.** Fourteen event types; three backends; the interface and replay use only events | Appendix A; reducer tests; three backends run through the same screens |
| O2 | A native agent loop with a small set of tested tools | **Met, with a gap in live testing.** Seven tools and a loop with compaction | 12 tool tests, 5 loop tests, 6 compaction tests. The loop has only run against a scripted model, never a real Anthropic or OpenAI model, because no key was available |
| O3 | Drive installed agents with their existing logins, no key | **Met** for Claude Code and OpenCode | Live approve and deny runs of both; detection |
| O4 | One permission gate: three modes, deny-list, folder boundary, approvals | **Met** | 38 permission tests; adapter tests; live denial |
| O5 | Live timeline, diff and replay in a pleasant desktop application | **Met.** Judged on the developer's review of the design and of the running application | Figures 5.1 to 5.7; packaged program verified |
| O6 | Treat the harness's own security as a requirement and review it | **Met.** The review found a real hole, now closed | Section 7.4 |
| O7 | A fair benchmark, honest about its limits | **Partly met.** The machinery and the fairness checks work; the data shows only that the suites are passed in full by a capable free model | Section 6.7 |
| O8 | Verify with tests and real runs | **Met** | 156 tests; live runs; interface walk-throughs |

## 8.2 What worked

**Reducing everything to one event stream.** This was the decision that paid off most. Adding the OpenCode adapter after the Claude Code adapter needed no interface change, and replay came almost for free, because replay is the reducer applied to a prefix of the log.

**Keeping the core free of interface code.** The benchmark runner, the manual live scripts and the application all call the same functions. A defect found in one place was fixed once.

**Fakes that speak the real protocols.** They made the adapter tests free, fast and deterministic, and they found a defect (the hang on abort) that live runs would have found only by luck.

**Using real data as test data.** The most valuable test fixture for the interface turned out to be a long real session. It found three markdown faults and a duplicated-command problem that no synthetic test had suggested.

**A review that asked "what can the agent influence?"** This found the git-configuration path, which no test, bug report or live run had.

## 8.3 What was harder than expected

**Undocumented protocols.** The permission flag that makes Claude Code ask is missing from its help text, and OpenCode's defaults are to *not* ask. Both were found only by experiment.

**Processes on Windows.** Stopping a program and everything it started, reliably, and waiting until it is done, took three separate changes and produced the orphaned-process defect.

**Free providers.** Their load varies by a factor of six between runs, and they sometimes produce nothing at all. A benchmark that treats this as agent failure is misleading, which is why the "no result" outcome exists.

**Writing a benchmark that is not too easy.** The revised suite was designed to need reasoning, and it was still passed in full. Calibrating task difficulty needs weaker or more varied agents than were available.

## 8.4 Limitations

1. **Evaluation is thin.** One agent, free models only, ten tasks, one run each. The comparison between agents that the benchmark was built for was not made. The effect of compaction was not measured.
2. **The native loop is unproven against a real model.** Its behaviour with real providers (rate limits, long contexts, provider-specific tool-call quirks) is untested.
3. **Windows only.** Process handling, shell selection and packaging are written to be portable but were tested on one system.
4. **The adapters depend on two programs' undocumented behaviour,** with no automatic check of the installed version.
5. **No agent-quality claim.** Flint makes agents visible and controllable. It does not make them better, and nothing here shows that it improves the outcome of a task.
6. **Usability was judged by the developer.** No study with other users was done.
7. **Security is reviewed, not audited.** One person reviewed the code; no external review or penetration test was done.
8. **The diff needs git.** A folder that is not a repository gets no diff.
9. **Markdown is not complete.** Links to local files are shown as text, and no HTML is rendered, by design.
10. **Context compaction shortens messages within one run.** The next run starts again from the full history.

## 8.5 Comparison with the approaches in Chapter 2

Table 2.1 contrasted building an agent, driving existing agents, and plugging into an editor. Flint's combination gave a concrete benefit and a concrete cost. The benefit is that the same screens, approvals and replay work for an agent Flint wrote and for two it did not. The cost is a dependence on the third-party programs' interfaces, which is the largest ongoing maintenance risk of the project. The editor approach was not tried and nothing here says how it would compare.
