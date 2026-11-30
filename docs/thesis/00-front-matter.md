<!-- Front matter. The build script turns this into the title page, then inserts the table of contents. -->

<div class="titlepage">

<p class="tp-kicker">Major Project Report</p>

# Flint

## An Agentic Coding Harness for the Desktop

<p class="tp-sub">Approval-first control of coding agents, with a Next.js interface in an Electron shell</p>

<p class="tp-meta">
Submitted by<br>
<strong>[Student name]</strong><br>
[Roll number] · [Programme and branch]<br><br>
Under the guidance of<br>
<strong>[Supervisor name]</strong><br>
[Designation], [Department]<br><br>
[Institution name]<br>
[Academic year]<br>
November 2026
</p>

</div>

## Certificate

<p class="placeholder">[Certificate text and signatures. Use your institution's template. This page is left for the supervisor and head of department.]</p>

## Declaration

<p class="placeholder">[Declaration of originality. Use your institution's template and make sure it matches your institution's rules on the use of tools and assistance in project work.]</p>

## Acknowledgements

<p class="placeholder">[Acknowledgements to the supervisor, the department, and anyone else you wish to thank.]</p>

<div class="pagebreak"></div>

## Abstract

Coding agents, programs in which a language model reads and edits a software project by calling tools in a loop, have moved from research prototypes to everyday developer tools. They are powerful, but they act on a person's files and shell, and the tools that exist today each ship their own interface, their own permission model and their own way of recording what happened. A developer who uses more than one agent has no single place to watch them, to approve or refuse their actions, to review the changes they make, or to compare how well they work.

This project builds **Flint**, a desktop application that addresses this gap. Flint is an *agentic coding harness*: the layer that surrounds the model loop and makes it safe, visible and measurable. It is written in TypeScript as a Next.js application hosted in an Electron window, on top of a UI-free core library. The core defines one normalized stream of events that every agent produces, one permission gate that every agent's actions pass through, and a JSON Lines session log from which any run can be replayed without calling a model.

Flint supports three kinds of backend behind a single interface: its own loop, built on the Vercel AI SDK with tools, context compaction and an Anthropic or OpenAI key; an adapter that drives the installed Claude Code command-line program over a streaming JSON protocol; and an adapter that drives a local OpenCode server over HTTP. The two adapters reuse the developer's existing logins, so no API key is needed for them. The interface shows a live timeline, approval cards (with a deliberate press-and-hold for destructive commands), a syntax-highlighted diff of the project's changes, a scrubbable replay, a command palette and light and dark themes.

Safety is treated as a first-class design goal. Flint confines agents to the project folder, blocks a small set of dangerous commands in every mode, offers three permission modes, locks its local API against web pages, encrypts stored API keys, and hardens its own use of git. A security review of the finished code found, and the project then closed, a path by which an agent could have made Flint's own diff panel run a command without approval; a test now reproduces that attack and checks that it fails.

The system is verified by 156 automated tests in 13 files, by live runs of both adapters through their approve and deny paths, by a browser and desktop-window walk-through of the interface, and by a benchmark of ten small programming tasks judged by hidden tests. The benchmark results are reported with their limits: a free model passed all ten tasks of a first, easy suite, which showed that suite could not separate agents, and the suite was replaced with harder tasks. The report states plainly which comparisons were measured and which were not.

**Keywords:** coding agents, agent harness, human-in-the-loop approval, permission model, Next.js, Electron, server-sent events, session replay, benchmark.

<div class="pagebreak"></div>
