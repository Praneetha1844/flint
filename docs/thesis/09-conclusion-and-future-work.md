# 9. Conclusion and future work

## 9.1 Conclusion

This project set out to build the layer that surrounds a coding agent: the part that lets a person see what the agent is doing, decide what it may do, look back at what it did, and measure how well it did it. The result, Flint, is a desktop application in TypeScript, with a Next.js interface in an Electron shell on top of a library that has no interface code.

The central idea is small and it held up. Every agent, whether Flint's own loop, the installed Claude Code program or a local OpenCode server, is reduced to one stream of events and asks one permission gate for permission. Everything a person sees follows from that stream: the live timeline, the approval cards, the diff, the replay and the benchmark. Adding a second third-party agent did not change the interface, which is the evidence for the design.

Safety was treated as a requirement, not a feature. Agents are confined to the project folder, a short list of dangerous commands is refused in every mode, destructive commands need a deliberate press-and-hold, the local API refuses web pages, keys are encrypted, and the harness's own use of git was hardened after a review found that an agent could have made the Changes panel run a command with no approval. The review is the part of the work most worth repeating on any similar tool.

The work is verified more thoroughly than its scale might suggest: 156 automated tests, fake programs that speak each agent's protocol, recorded real output, live runs of both adapters through their approve and deny paths, and walk-throughs of the interface in a browser, the desktop window and the packaged program. Eighteen problems found along the way, from missing tool mappings to leaked processes, are recorded with how each was found.

The result the project cannot claim is a comparison of agents. The benchmark's machinery was built and verified, but the only agent benchmarked, running free models, passed both the first suite and a harder revised suite in full, so there is no difference to report. That finding is itself recorded as it is, because a benchmark that cannot fail an agent tells the reader nothing, and the way to find that out is to run it.

## 9.2 Future work

In order of how much each would add:

1. **A real comparison.** Run the benchmark on Claude Code and on Flint's native loop with an API key, several times per task, on tasks that sometimes fail. Then run the compaction experiment (on against off) on tasks long enough to need it. The harness supports all of this; it needs budget and harder tasks.
2. **A live test of the native loop** against Anthropic and OpenAI models, to find provider-specific problems.
3. **Adapters for Codex CLI and Gemini CLI.** Both are already detected. They would use the same event stream and gate.
4. **A version check for the adapters**, with a known-good list and a clear message when an installed program is newer than anything tested.
5. **Stronger command control.** Parse commands properly instead of matching text, and run agents' shells in an operating-system sandbox (a restricted token or a container) so the folder boundary applies to commands too.
6. **Review before apply.** Let an agent work on a copy and show the diff for acceptance before changes reach the real folder, instead of showing them afterwards.
7. **macOS and Linux builds and tests.**
8. **A usability study** with developers other than the author.
9. **Sub-agents and tool servers.** Show nested agents in the timeline, and offer a way to attach Model Context Protocol tools to the native loop under the same gate.
10. **A richer diff view,** such as a side-by-side editor view with per-hunk revert.
