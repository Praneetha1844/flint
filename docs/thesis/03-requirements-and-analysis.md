# 3. Requirements and analysis

## 3.1 Users and use cases

Flint has one kind of user: a developer working alone on a project on their own computer. Their main use cases are:

| ID | Use case | Outcome |
|---|---|---|
| UC1 | **Start a task.** Pick a project folder, an agent and a permission mode, and describe the task. | The agent starts and its work streams into a timeline. |
| UC2 | **Decide on an action.** The agent asks to run a command or change a file. | The person sees exactly what is requested and approves once, always allows it, or denies it. |
| UC3 | **Review the result.** | The person sees what changed in the project as a diff, and the cost of the run. |
| UC4 | **Revisit a past run.** | The person replays the session step by step without calling a model. |
| UC5 | **See what is available.** | The person sees which agents are installed and ready, and can test one. |
| UC6 | **Compare agents.** | The person runs the same tasks on several agents and sees pass, fail and cost. |

## 3.2 Functional requirements

| ID | Requirement | Objective |
|---|---|---|
| FR1 | Every backend produces the same normalized event stream. | O1 |
| FR2 | The interface renders only that stream, so adding a backend needs no interface change. | O1 |
| FR3 | The native loop provides tools to read, write and edit files, list folders, search text, run shell commands and publish a plan. | O2 |
| FR4 | The application finds Claude Code and OpenCode on the machine and drives them with their own logins. | O3 |
| FR5 | The permission gate offers Ask, Auto-edit and Auto modes. | O4 |
| FR6 | A deny-list blocks dangerous commands in every mode. | O4 |
| FR7 | Agents cannot read or write outside the project folder, including through links. | O4 |
| FR8 | Approvals are answered in the interface, by pointer or keyboard, and a paused run never hangs. | O4 |
| FR9 | Commands that delete work need a deliberate press-and-hold rather than a single click. | O4 |
| FR10 | The application shows a live timeline, a syntax-highlighted diff and token and cost totals. | O5 |
| FR11 | Every session is written to a log, and any finished session can be replayed from it. | O5 |
| FR12 | A command palette, light and dark themes and keyboard answers to approvals. | O5 |
| FR13 | API keys are stored encrypted and never returned to the page. | O6 |
| FR14 | A benchmark runs the same tasks on chosen backends and reports pass, fail and cost. | O7 |
| FR15 | The application is installable on Windows. | O5 |

## 3.3 Non-functional requirements

| ID | Requirement |
|---|---|
| NFR1 | **Safety by default.** The default mode is Ask. Unknown or unparseable input is refused, not allowed. |
| NFR2 | **Locality.** No cloud service, no account. Data stays on the machine. |
| NFR3 | **Responsiveness.** Streamed output appears as it arrives. Reading a long session does not freeze the interface. |
| NFR4 | **Reliability.** Closing the application, aborting a run or a crash must not leave agent processes running. |
| NFR5 | **Verifiability.** Every behaviour that affects safety has an automated test. |
| NFR6 | **Honesty of reporting.** Results are reported with their limits; an infrastructure failure is not reported as an agent failure. |
| NFR7 | **Accessibility.** Controls are real buttons and inputs with names, focus is visible, and motion respects the reduced-motion setting. |

## 3.4 Assumptions and constraints

- The target is Windows 11 with Node.js 22. The code avoids Windows-only assumptions, but only Windows was tested.
- The agents are installed by the user. Flint does not install them and does not read their credential files.
- A single user runs a single project at a time. There is no authentication because there is no second user.
- The project was built and tested by one developer. The scope in Section 1.4 reflects that.

## 3.5 Risk analysis

The risks below were identified before and during design, with the mitigation chosen for each. Chapter 6 records which turned out to matter.

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| The agents' protocols are undocumented or change. | High | High | Probe them first (the *spikes*, Section 3.6); record findings; test the adapters against recorded real output and against fake programs that speak the same protocol; show the detected version in the interface. Checking a version against a known-good list was left as future work. |
| An agent damages the user's files. | Medium | High | Folder boundary, deny-list, three modes, approvals showing the exact request. |
| The harness itself becomes a way to run commands without approval. | Medium | High | Review of every place Flint runs a process or touches a path; tests that reproduce attacks. |
| A web page abuses the local API. | Medium | High | Host, Origin and per-launch cookie checks. |
| Leaked API keys. | Low | High | Encrypt with the operating system account; never send keys back to the page. |
| Agent processes outlive the application. | High | Medium | Stop processes by process id and tree; exit hooks; idle cleanup; tests. |
| The benchmark cannot tell agents apart. | Medium | Medium | Check that every task fails untouched and passes with a reference solution; replace tasks that are too easy. |
| A free model provider stalls and distorts results. | High | Medium | A "no result" outcome that is not counted as failure. |
| Scope too large for one developer. | High | High | Core first; one benchmark of ten tasks; defer Codex and Gemini adapters. |

*Table 3.1: Risk register.*

## 3.6 Feasibility: what the first experiments showed

Before designing the adapters, small throw-away scripts ("spikes") ran the same task through each program and recorded everything it emitted. The task was: read a file, then create a second file with its contents in upper case. The full findings are in the adapter findings document; four of them changed the design.

1. **Claude Code can ask Flint for permission.** Started with a streaming JSON protocol on its standard input and output, and with a flag that is not listed in its help text (`--permission-prompt-tool stdio`), it sends a `can_use_tool` request for each action that needs permission and waits for Flint's answer. Without the flag it silently refuses. This made a shared permission gate possible.
2. **OpenCode does not ask by default.** Its default agent edits files without asking. A permission request appears only if Flint starts the server with a configuration that sets edits and commands to "ask". Flint injects that configuration through an environment variable.
3. **"Connected" does not mean "working".** OpenCode's provider list reported a provider as connected although its stored key was rejected with an authentication error when a prompt was sent. Detection that only lists what is configured would show a green light for an agent that cannot answer. The interface therefore separates a free check (the program is installed) from a real test (a prompt is sent) that the user starts.
4. **One flag would have broken the "no key" goal.** Claude Code's `--bare` mode, which looks like a good way to reduce its startup context, never reads the stored login. Using it would have forced an API key. The finding was recorded in the findings document and the flag is not used.

The two Claude Code runs reported a cost of about $0.16 each, so the spikes used roughly thirty cents of the developer's own subscription usage plus some calls to a free OpenCode model. They removed the largest technical risk before any interface was built.
