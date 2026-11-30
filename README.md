<div align="center">

<img src="docs/images/logo.svg" alt="Flint" width="84" height="84">

# Flint

**A desktop harness for coding agents.**<br>
Run them on your own projects, approve what they do, review what they changed, and replay any session.

<p>
<img alt="Tests" src="https://img.shields.io/badge/tests-156%20passing-5fd0a3?style=flat-square">
<img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square">
<img alt="Next.js" src="https://img.shields.io/badge/Next.js-16-111111?style=flat-square">
<img alt="Electron" src="https://img.shields.io/badge/Electron-45-47848f?style=flat-square">
<img alt="Platform" src="https://img.shields.io/badge/Windows-11-0078d4?style=flat-square">
</p>

<a href="docs/pdf/Flint-Thesis.pdf">Thesis (PDF)</a> ·
<a href="docs/user-guide.md">User guide</a> ·
<a href="docs/architecture.md">Architecture</a> ·
<a href="docs/security.md">Security</a> ·
<a href="docs/development.md">Development</a>

<br>

<img src="docs/images/screenshots/02-session.png" alt="Flint showing a finished session: the timeline of tool calls with their approvals on the left and a syntax-highlighted diff on the right" width="100%">

</div>

<br>

## Why Flint

Coding agents can read, edit and run things on your machine. That is what makes them useful, and what makes them risky. Each agent has its own screen, its own permission prompts and its own log, so using two of them means learning everything twice, and there is no common way to ask which one actually does better.

Flint is the layer around the agent that stays the same whichever agent is inside:

- **See everything.** A live timeline of what the agent says and does, the command or change behind every action, and the diff of what it touched.
- **Decide everything.** Ask before every edit and command, or loosen it. Dangerous commands are blocked in every mode. Deleting things needs a deliberate press-and-hold.
- **Look back.** Every session is a log you can replay step by step, for free, because replay never calls a model.
- **Use what you already have.** Flint drives the **Claude Code** and **OpenCode** you have installed, with their own logins and no API key, and also has its own agent for Anthropic and OpenAI.
- **Measure.** A benchmark gives every agent the same tasks and lets hidden tests decide who passed.

## Screens

<table>
<tr>
<td width="50%"><img src="docs/images/screenshots/03-approval.png" alt="An approval card showing the exact lines the agent wants to change"><br><sub><b>Approvals show the real change.</b> Approve once, always allow, or deny, from the mouse or with Y, A and N.</sub></td>
<td width="50%"><img src="docs/images/screenshots/04-replay.png" alt="Replay of a session with a scrubber and an event inspector"><br><sub><b>Replay any session.</b> Scrub through the log, change speed, and inspect each raw event.</sub></td>
</tr>
<tr>
<td width="50%"><img src="docs/images/screenshots/06-light-theme.png" alt="The session screen in the light theme"><br><sub><b>Light and dark,</b> from the same design tokens.</sub></td>
<td width="50%"><img src="docs/images/screenshots/01-launch.png" alt="The launch screen listing the agents Flint found"><br><sub><b>Finds your agents.</b> Claude Code, OpenCode, and detection of Codex and Gemini.</sub></td>
</tr>
</table>

More in the [design document](docs/design.md): the command palette, settings and the benchmark screen.

## How it works

<img src="docs/images/diagrams/architecture-overview.svg" alt="System architecture: Electron shell, Next.js app, core library with three backends, and the agents outside Flint" width="100%">

Every agent, whether Flint's own loop, the Claude Code program or an OpenCode server, is reduced to **one stream of events** and asks **one permission gate** before it acts. The interface is a function of that stream, so adding an agent changes nothing on screen. A session log is the same stream saved as one JSON object per line, which is why replay is exact and free.

<img src="docs/images/diagrams/backends.svg" alt="Three backends implementing one AgentBackend interface" width="100%">

<img src="docs/images/diagrams/permission-gate.svg" alt="Flow chart of the permission gate" width="100%">

## Get started

Needs **Node.js 22+** and **git**. Developed and tested on **Windows 11**.

```bash
git clone https://github.com/Praneetha1844/flint.git
cd flint
npm install
npm run start:desktop -w @flint/desktop    # build, then open the desktop app
```

To make a Windows installer instead: `npm run dist -w @flint/desktop`. Other commands (development server, tests, the benchmark) are in the [development guide](docs/development.md).

Flint needs at least one agent. Install [Claude Code](https://www.anthropic.com/claude-code) or [OpenCode](https://opencode.ai) and sign in to it as you normally would, or add an Anthropic or OpenAI API key in Settings for Flint's own agent.

**First task:** choose a project folder (a git repository gives you the diff), pick an agent and a mode, describe the task, and press Enter. The [user guide](docs/user-guide.md) covers the rest.

## Permission modes

| Mode | Runs on its own | Waits for you |
|---|---|---|
| **Ask** (default) | Reading and searching | Every edit and every command |
| **Auto-edit** | Reading and editing files in the folder | Commands |
| **Auto** | Everything | Nothing, but a built-in deny-list still blocks dangerous commands |

## Safety

The agent is confined to the project folder, including through symlinks. A deny-list refuses force pushes, recursive deletes of a root or home folder, formatting a drive and piping a download into a shell, in every mode. The local API refuses web pages. Saved keys are encrypted with your Windows account and never returned to the page.

A security review of Flint's own code found one real hole, now closed and covered by a test that reproduces the attack: an agent could have edited `.git/config` so that Flint's diff panel ran a command with no approval. The story is in the [security document](docs/security.md).

> **Know the limits.** The deny-list matches command text and is not a sandbox, and the folder boundary covers file tools, not shell commands. Use Ask mode for work that matters, and keep your project in git.

## Quality

- **156 automated tests** in 13 files, and a strict type check of three projects.
- Adapters are tested against **recorded real output** and against **fake programs that speak the same protocols**, and were run live on approve and deny paths against the real Claude Code and OpenCode.
- Every figure and screenshot in the documentation comes from the running application.

## Benchmark

Ten small programming tasks, each a starting repository plus hidden tests the agent cannot see. The test suite proves each task **fails untouched** and **passes with its reference solution**. If the provider stalls before the agent starts, the run is recorded as *no result*, not as a failure.

The honest result so far: a free model run through OpenCode passed **all ten tasks** of the revised suite (median 6.5 tool calls and 29 seconds each), just as a free model had passed the easier first suite. That shows the machinery works end to end and says nothing about how agents compare. Claude Code and Flint's own loop were not benchmarked, because they cost money or need an API key. [Evaluation](docs/evaluation.md) has the details and the limits.

## Documentation

| | |
|---|---|
| [**Thesis**](docs/pdf/Flint-Thesis.pdf) | The full project report: background, design, implementation, testing, security, evaluation |
| [User guide](docs/user-guide.md) | First task, approvals, replay, settings, troubleshooting |
| [Architecture](docs/architecture.md) | Layers, events, backends, permissions, decisions and their costs |
| [Security](docs/security.md) | Threat model, controls, residual risks |
| [Design](docs/design.md) | Principles, colour, type, motion, screens |
| [Evaluation](docs/evaluation.md) | Tests, live runs and the benchmark |
| [Development guide](docs/development.md) | Build, test, package, extend |
| [Reference](docs/reference.md) | The event schema and the HTTP API |
| [Adapter findings](docs/adapter-findings.md) | What Claude Code and OpenCode actually do, measured |

## Project layout

```
packages/core/    the library: events, permissions, tools, backends, session log (no UI code)
apps/desktop/     the Next.js app and the Electron shell
bench/            ten benchmark tasks, the runner, saved results
docs/             documentation, the thesis, diagrams and screenshots
tools/            builds the PDFs from the Markdown
```

## Status

A finished major project, not a product. It runs on Windows 11. Codex CLI and Gemini CLI are detected but have no adapter yet. The native agent loop has been tested against a scripted model, not yet against a live Anthropic or OpenAI model. macOS and Linux are untested. The [thesis](docs/pdf/Flint-Thesis.pdf) lists every limitation and the future work.

## License

No license has been chosen yet, so all rights are reserved until one is added.

<br>

<div align="center"><sub>Built by <a href="https://github.com/Praneetha1844">Praneetha1844</a></sub></div>
