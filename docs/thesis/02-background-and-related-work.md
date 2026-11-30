# 2. Background and related work

## 2.1 Language-model agents

A language model on its own only produces text. An *agent* wraps the model in a loop that lets its text cause actions. The loop is simple to state:

1. Send the conversation so far, and a description of the available tools, to the model.
2. If the reply asks to call a tool, run it and append the result to the conversation.
3. Repeat until the model replies without asking for a tool, or a limit is reached.

The ReAct approach of Yao et al. [1] showed that interleaving *reasoning* text with *actions* lets a model plan, act, observe the result and revise, and Schick et al. [2] studied how models can learn to decide when to call an external tool. Wei et al. [8] showed that asking a model to write out intermediate reasoning improves its answers on multi-step problems. Together these ideas describe the loop that every coding agent uses. Anthropic's practical guide to building agents [9] distinguishes simple fixed workflows from open-ended agents, and recommends the simplest design that works; Flint's native loop follows that advice (Section 5.3).

## 2.2 Coding agents

A *coding agent* is an agent whose tools let it work on a software project. The usual tools are the same few operations a developer uses at a terminal: read a file, search the project, change a file, run a command. Several kinds of product exist:

- **Terminal agents**, which run in a shell and print their progress. Claude Code and OpenCode, the two agents Flint drives, are of this kind.
- **Editor-integrated assistants**, which run inside a code editor and propose changes in place.
- **Research systems**, such as SWE-agent [5], which studied how the design of the *interface* between a model and a computer affects how well the model fixes real software issues.

Two further developments matter for this project. First, the Model Context Protocol [16] standardizes how tools are offered to a model. It concerns the model's side of the loop, and Flint does not implement it, but it shows the same trend towards common interfaces that Flint applies to the *human's* side. Second, several terminal agents can now run without a person at the keyboard, printing structured events as they work. This is what makes it possible to drive them from another program, which is the basis of Flint's adapters (Section 5.4).

## 2.3 Evaluating coding agents

Code generation has traditionally been evaluated by asking a model to write a function from its description and running hidden tests, as in HumanEval [3]. SWE-bench [4] moved to a harder and more realistic setting: given a real issue from a popular open-source repository, produce a change that makes the project's tests pass. Both rely on the same idea, that *a test the agent cannot see decides the result*, and Flint's benchmark (Section 4.9) uses it at a much smaller scale.

Two cautions from this literature shaped the benchmark. A benchmark is only informative if tasks are neither trivially easy nor impossible, and results from a few tasks are noisy. Chapter 6 describes how the first version of Flint's task suite was too easy to separate agents, and reports results with their limits.

## 2.4 Safety of tool-using agents

An agent that can run commands has the authority of the user who started it. Three bodies of ideas apply.

**Least privilege.** Saltzer and Schroeder's classic principles [7] include *least privilege* (a program should have only the access it needs) and *fail-safe defaults* (access is denied unless explicitly granted). Flint's workspace boundary and its default Ask mode apply these directly.

**Indirect prompt injection.** Greshake et al. [6] showed that when a model reads text from a source an attacker controls, such as a web page, a document or a code comment, that text can contain instructions that the model then follows as if the user had given them. A coding agent reads many files it did not write, so it must be assumed that the model's behaviour can be steered by the contents of the project. The consequence for design is that the *harness* cannot rely on the model to refuse. It must limit what a steered agent can do.

**Human approval.** Putting a person between the model's request and its effect is the oldest safeguard. It works only if the person can see exactly what is being requested and can answer quickly, and only if the system cannot be tricked into acting without asking. Chapter 5 describes how Flint shows the command or the change itself, and Chapter 7 describes a case where an unrequested action would have been possible, and how it was closed.

A related network threat applies to any program that listens on the local machine. A web page in the user's browser can try to send requests to `127.0.0.1`. *DNS rebinding* [11] is a technique by which such a page makes the browser treat an attacker's domain name as the local address and so bypass the browser's same-origin protection. A local server that accepts any request that reaches it is therefore exposed, and Flint's API guard (Section 5.6) is designed with this in mind.

## 2.5 Technologies used

| Technology | Role in Flint |
|---|---|
| **Next.js** [15] (App Router, React) | The interface and the HTTP routes that start sessions, stream events and answer approvals |
| **Electron** [14] | Wraps the application in a desktop window, provides the native folder picker and encrypted key storage |
| **Server-sent events** [10] | One-way stream of events from server to browser, with automatic reconnection and a standard way to resume from the last event received |
| **JSON Lines** [12] | The session log: one JSON object per line, appended as events happen |
| **Vercel AI SDK** [13] | Provider-independent streaming of model output and tool calls, used by Flint's native loop |
| **git** [17] | Source of the diff shown for the project |

## 2.6 What is missing

Existing agents are capable, but each is a closed experience. The gap this project addresses is not another agent. It is the **layer around agents** that is the same whichever agent is inside:

- one place to watch and approve what agents do;
- permission rules that apply uniformly, including to agents the harness did not write;
- a record of each run that can be replayed;
- a fair way to compare agents on the same tasks.

Table 2.1 compares three ways of building such a layer, and states why Flint combines the first two.

| Approach | What it gives | Limitation |
|---|---|---|
| **Build an agent** (own loop) | Full control: Flint decides every tool and every permission | Needs an API key; is one more agent rather than a view over existing ones |
| **Drive existing agents** (adapters) | Uses the logins and tuning developers already have; no key | Depends on each program's interface, parts of which are undocumented |
| **Plug into an editor** | Close to where code is written | Tied to one editor; cannot give one view across several agents |

*Table 2.1: Approaches to a harness around coding agents.*

Flint builds its own loop so that there is an agent whose every behaviour is known and testable (and so that features such as context compaction can be measured), and drives existing agents so that the harness is useful on day one with tools the developer already has. The two meet at one event stream and one permission gate (Chapter 4).
