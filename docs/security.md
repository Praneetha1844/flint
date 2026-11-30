# Security

Flint runs programs that can change a person's files and run commands, so its own security matters more than usual. This page summarizes the model; the full analysis, with the case study, is in Chapter 7 of the [thesis](thesis/07-security-analysis.md).

![Defence in depth](images/diagrams/defence-in-depth.svg)

## What Flint protects

- The files in the project folder, and, behind them, whatever the shell can reach.
- API keys the user saves for Flint's own agent.
- The ability to start agents (which is the ability to run commands).

## The threats and the controls

| Threat | Control | Code | Test |
|---|---|---|---|
| An agent reads or writes outside the project, even through a link | Paths are resolved against the real project root following links and junctions | `packages/core/src/workspace.ts` | `workspace.test.ts`, `tools.test.ts`, adapter tests |
| An agent runs a destructive command | Ask mode shows the command; a deny-list refuses a fixed set in every mode; destructive commands need a one-second hold | `permissions.ts`, `Blocks.tsx` | `permissions.test.ts` (38) |
| An agent makes Flint run a command through git configuration | Edits under `.git` are refused; Flint's git calls disable fsmonitor, hooks, external diff and text converters | `permissions.ts`, `server/changes.ts` | `changes.test.ts` plants the attack |
| A web page calls the local API (including DNS rebinding) | `Host` must be local, `Origin` must match, and the desktop app needs a per-launch `HttpOnly`, `SameSite=Strict` cookie | `server/guard.ts`, `electron/main.cjs` | `api-security.test.ts` |
| An API key leaks | Encrypted with the OS account by the main process; never returned to the page; the save route needs a token only the main process has | `electron/main.cjs`, `api/settings/keys` | `api-security.test.ts` |
| Agent processes outlive the app, or a run cannot be stopped | Stop by process id and tree, waiting; exit hook; idle cleanup; bounded wait after abort | `proc.ts`, adapters, `registry.ts` | Adapter abort tests; a leak check |
| Agent output attacks the interface | No raw HTML; only `http(s)` links, opened with `noopener noreferrer` | `components/RichText.tsx` | `RichText.test.tsx` |
| A session id escapes its folder | Ids must match `s_` plus lowercase letters and digits | `server/registry.ts` | `api-security.test.ts` |

## Limits you should know

1. **The deny-list is not a sandbox.** It matches command text and can be evaded by an alias or an encoded script. In Ask mode a person reads each command; that is the protection that matters.
2. **The folder boundary covers file tools, not shell commands.** A command can read any file you can.
3. **Auto mode removes the human check.** Only the deny-list remains.
4. **The Claude Code and OpenCode adapters rely on behaviour those programs do not document.** An update could change it.
5. **Another program running as your Windows user** is outside the threat model.

## Practical advice

Use Ask mode for work that matters. Use Auto only on a folder under version control that is backed up. Keep the project in git so the Changes panel can show what happened and git can undo it.

## Reporting a problem

Please open an issue on the repository, or contact the maintainer privately for anything that could be abused.
