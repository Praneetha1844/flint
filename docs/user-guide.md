# Flint user guide

Flint runs a coding agent on a project folder and keeps you in control while it works. This guide covers installing it, running your first task, answering approvals, and reviewing the result.

## 1. Install and open

**From the installer.** Run `Flint Setup 0.0.0.exe`. Windows may warn that the publisher is unknown, because the installer is not code-signed. Choose where to install and finish the wizard.

**From source.** See the [development guide](development.md). `npm run start:desktop -w @flint/desktop` builds and opens the application.

Flint needs at least one agent. It looks for **Claude Code** and **OpenCode** on your machine and can also use its own agent with an Anthropic or OpenAI API key. You do not need a key for Claude Code or OpenCode: each keeps its own login, and Flint never reads their login files.

## 2. Your first task

![The launch screen](images/screenshots/01-launch.png)

1. **Choose a folder.** Click the folder button at the top of the sidebar. The agent works only inside this folder. For the diff to work, the folder should be a git repository.
2. **Choose an agent.** The drop-down lists the agents that are ready. If none is listed, see *Troubleshooting* below.
3. **Choose a mode** (Ask, Auto-edit or Auto). If you are unsure, leave it on **Ask**.
4. **Describe the task** and press **Enter** or **Start**. Shift+Enter adds a new line.

Below the box, *Found on this machine* shows every agent Flint detected. "Installed" means the program was found. Press **Test** to confirm it really answers; this sends one short prompt and may use a few tokens.

## 3. Watching a run

![A finished session with its diff](images/screenshots/02-session.png)

The **timeline** in the middle shows what you asked, what the agent says, and each thing it does as a card: *Read*, *Edit*, *Run*, *Search*. Click a card to open it. An opened command card shows the full command (with a copy button) and its output. A card marked **Approved** or **Denied** records how you answered.

The **sidebar** lists your sessions with a coloured dot: a pulsing dot is a run in progress, and a steady dot is a run waiting for you.

The **Changes** panel on the right shows what has changed in the project, file by file, with additions in green and removals in red. It updates while the agent works. It needs a git repository; otherwise it says so.

At the bottom of the timeline, **Jump to latest** appears if you scroll up while a run is streaming. The counter beside the mode switch shows the tokens (and cost, when the agent reports it) used so far. The square button stops the run.

## 4. Permission modes

| Mode | What runs on its own | What waits for you |
|---|---|---|
| **Ask** (default) | Reading and searching | Every edit and every command |
| **Auto-edit** | Reading, searching and editing files in the folder | Commands |
| **Auto** | Everything | Nothing, except that a built-in list of dangerous commands is still blocked |

You can change the mode at any time from the switch in the composer or the command palette. In **Auto** mode, treat the agent as having the same access to the folder that you have.

**Always blocked, in every mode:** forcing a git push, deleting a root or home folder recursively, formatting a drive, piping a download into a shell, and editing anything inside the `.git` folder. The agent is told the action was refused. This list stops obvious mistakes; it is not a sandbox, so read commands in Ask mode when the work matters.

## 5. Answering an approval

![An approval card](images/screenshots/03-approval.png)

When the agent wants to change a file or run a command in Ask mode, the run pauses and a card shows exactly what is requested: the command, or the lines that would be added and removed.

| Button | Key | Effect |
|---|---|---|
| **Approve once** | Y | Allow this one action |
| **Always allow** | A | Allow the same kind of action for the rest of the session (for commands, the same first word) |
| **Deny** | N | Refuse. The agent is told and usually tries something else |

The keys work when no text box has focus.

**Commands that delete or discard work** (such as `rm -rf node_modules`, `git reset --hard` or `git clean`) show a **Hold to approve** button instead. Press and hold it for one second (or hold Enter or Space). The one-key approval shortcuts are turned off for these. Deny still works with N.

## 6. Replaying a session

![The replay screen](images/screenshots/04-replay.png)

Open any finished session and choose **Replay**. Press play to watch it unfold at 1×, 2× or 4×, drag along the timeline to jump, or step one event at a time with the arrow keys. The **inspector** on the right shows the raw event at the current position. Replay reads the saved log and never calls a model, so it costs nothing.

A session from before you last closed Flint opens **read-only**: you can read it and replay it, but not continue it.

## 7. Providers and settings

![Providers and settings](images/screenshots/05-settings.png)

- **Agents on this machine** lists what was found, with a **Test** button for each.
- **OpenCode model** lets you pick which model OpenCode uses, written as `provider/model`. Leave it empty to use OpenCode's own default.
- **Flint's own agent** takes an Anthropic or OpenAI API key. Keys are encrypted with your Windows account and never shown again after saving.
- **New sessions start in** sets the default permission mode.
- **Appearance** switches between dark and light.

![Light theme](images/screenshots/06-light-theme.png)

## 8. Keyboard

| Keys | Action |
|---|---|
| **Ctrl+K** | Open the command palette |
| **Enter** | Send the message |
| **Shift+Enter** | New line |
| **Y / A / N** | Approve once / Always allow / Deny, for the oldest waiting approval |
| **← →** on the replay timeline | Step one event |

![The command palette](images/screenshots/07-command-palette.png)

The palette finds sessions by their title and switches modes and themes.

## 9. Benchmarks

The **Benchmarks** screen compares agents on ten small programming tasks. Each task is run in a fresh copy of a small project, and tests the agent cannot see decide whether it passed. To produce results, run from the project folder:

```bash
npm run bench -- --backends opencode --opencode-model opencode/big-pickle
```

Claude Code runs use your subscription (roughly $0.15 to $0.40 per task), so try `--tasks lru-cache,semver-compare` first. If the provider stalls before the agent starts, the task is shown as a dash and is not counted as a failure.

## 10. Where your data is

| What | Where |
|---|---|
| Session logs | `sessions\<id>.jsonl` in Flint's data folder |
| Saved API keys (encrypted) | `keys.json` in the same folder |
| Benchmark reports | `bench\latest.json` |

The data folder is `%APPDATA%\Flint` for the installed application, and `%APPDATA%\@flint\desktop` when run from source. Deleting a session log removes that session from the list.

## 11. Troubleshooting

| Problem | What to do |
|---|---|
| **No agent in the list** | Install Claude Code or OpenCode and make sure the command works in a terminal (`claude --version`, `opencode --version`), or add an API key under Providers and settings. |
| **"Installed" but the agent fails** | Press **Test**. The message shows what the agent said, for example a rejected key. Sign in again in that agent's own program. |
| **A run stalls with no output** | Some free model providers stall under load. Stop the run and try again, or choose another model. |
| **The Changes panel says it is not a git repository** | Run `git init` in the project folder. |
| **A past session is read-only** | By design. Replay it, or start a new session. |
| **An agent keeps asking about the same command** | Press **Always allow** for that command, or switch to Auto-edit. |
| **Something looks wrong** | Close and reopen Flint. Closing stops the server and any agent processes it started. |
