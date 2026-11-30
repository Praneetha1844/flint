# 1. Introduction

## 1.1 Background and motivation

For most of the history of programming tools, a tool did what it was told. A compiler compiled; a formatter formatted. A *coding agent* is different. It is a program in which a large language model is given a goal ("add pagination to this endpoint and make the tests pass") and a set of tools, and then decides for itself which files to read, what to change and which commands to run, looping until it believes the goal is met. Terminal programs such as Claude Code and OpenCode, assistants inside code editors, and research systems all follow this pattern.

The pattern is useful because it removes the clerical work between an intention and a working change. It is risky for the same reason. An agent that can edit files and run shell commands can also delete work, run a command it should not, or be steered by text it reads inside the project (a comment, a README, a web page) into doing something its user never asked for. The developer therefore needs to *see* what the agent is doing, to *decide* what it may do, and to be able to *look back* at what it did.

Today each agent solves these problems in its own way. Each has its own screen, its own permission prompts and its own log, if it has one. A developer who uses two agents, or who wants to try a third, relearns all of it each time. There is also no common way to ask the question that matters when choosing between them: on the same task, which one actually gets it right, how much does it cost and how long does it take?

## 1.2 Problem statement

> Design and build a desktop application that lets one person run, watch, control and compare coding agents on their own machine, so that the person stays in control of what the agents do to their files and every run can be reviewed afterwards.

The problem splits into four parts.

1. **Unification.** Different agents expose different interfaces: a Python or JavaScript library, a command-line program that streams JSON, a local HTTP server. A single interface has to hide that difference without hiding the agent's behaviour.
2. **Control.** Approvals, refusals and hard limits have to work the same way for every agent, including agents Flint did not write.
3. **Visibility.** The timeline of what an agent said and did, the changes it made, and the cost of the run have to be readable while it happens and after it ends.
4. **Measurement.** There has to be a way to give several agents the same tasks and judge the results fairly.

## 1.3 Objectives

The project set out to meet the following objectives. The final chapter returns to each of them.

| # | Objective |
|---|---|
| O1 | Define one event model that any agent backend can produce and any interface can render. |
| O2 | Provide an agent loop of Flint's own, built from standard parts, with a small set of well-tested tools. |
| O3 | Drive agents that are already installed on the machine (Claude Code and OpenCode) using their existing logins, with no API key. |
| O4 | Put a single permission gate in front of every action, with three modes, a hard deny-list, a project-folder boundary and approvals answered in the interface. |
| O5 | Show a live timeline, the project's diff, and a replay of any finished session, in a desktop application that is pleasant to use. |
| O6 | Treat the security of the harness itself as a requirement, and review it. |
| O7 | Provide a fair benchmark, and be honest about what it does and does not show. |
| O8 | Verify the system with automated tests and with real runs, not only with mock objects. |

## 1.4 Scope

**In scope.** A single-user desktop application for Windows 11 that runs agents against one project folder at a time. Three backends: Flint's own loop (Anthropic and OpenAI models), Claude Code and OpenCode. Detection of other installed agents. Session logs and replay. A git-based diff view. A benchmark runner and results screen. A Windows installer.

**Out of scope.** Multi-user accounts and any cloud service. Running agents in a remote or containerized sandbox. An editor for modifying code by hand inside the application. Adapters for Codex CLI and Gemini CLI, which Flint detects but does not yet drive. Support for macOS and Linux, which the code does not rule out but which was not tested.

## 1.5 Contributions

1. A **normalized event model** and a UI that is a pure function of it, so that adding a backend does not change the interface (Chapter 4).
2. A **shared permission gate** applied to a native loop and to two third-party agents, including a way to answer their permission prompts from Flint's own interface (Chapters 4 and 5).
3. Two **adapters** for existing agents, with the undocumented parts of their protocols recorded and tested (Chapter 5 and the adapter findings document).
4. A **security review of the harness itself**, which found and closed a command-execution path through git configuration, with a test that reproduces the attack (Chapter 7).
5. A **benchmark** whose tasks are checked, on every test run, to fail untouched and pass with a reference solution, together with an honest account of how the first version of the suite turned out to be too easy (Chapter 6).
6. A **documented, tested, packaged application**: 156 automated tests, a Windows installer, and this report.

## 1.6 Organisation of this report

Chapter 2 reviews agents, their evaluation and their risks. Chapter 3 states requirements and the risks identified before building. Chapter 4 presents the design, and Chapter 5 the implementation. Chapter 6 describes testing and evaluation, including every defect found along the way. Chapter 7 analyses security. Chapter 8 discusses results and limitations, and Chapter 9 concludes. The appendices give the event schema, the HTTP interface, the benchmark task specifications and build instructions.
