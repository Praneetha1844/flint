# Design

Flint's interface is quiet, dense and keyboard-first. The aim is that the agent's work is the loudest thing on screen, and the one colour that is not grey means *this needs your attention*.

The interface was designed before it was built: a canvas of a foundations page and seven screens (launch, a running session, an approval, diff review, replay, settings and benchmarks), reviewed and revised, then implemented from the same tokens. An early direction, warm stone with a serif display face, was replaced after review by the neutral, compact style described here, in the manner of Linear and Notion.

![The finished session screen](images/screenshots/02-session.png)

## Principles

1. **The stream is the interface.** Every screen is a pure function of the event stream, so what is shown is always what happened.
2. **One accent.** Indigo marks work in progress, a pending approval and the primary action. Green and red appear only for success and removal.
3. **Show the thing itself.** An approval shows the real command or the real lines changed, not a summary.
4. **Motion explains a change.** If nothing changed, nothing moves. Every animation can be interrupted and is removed under the system's reduced-motion setting.
5. **Keyboard first.** Every frequent action has a key, and the key is shown on the control.

## Colour

Colours are defined in `oklch` as tokens in `apps/desktop/src/app/globals.css`, and a light theme overrides the same tokens.

| Token | Dark | Use |
|---|---|---|
| `--bg-0` | `oklch(0.150 0.004 265)` | Window |
| `--bg-1` | `oklch(0.180 0.004 265)` | Panels, sidebar |
| `--bg-2` | `oklch(0.210 0.005 265)` | Cards, raised surfaces |
| `--bg-3` | `oklch(0.250 0.006 265)` | Hover, selected |
| `--line` / `--line-soft` | `0.320` / `0.255` | Borders |
| `--t1` / `--t2` / `--t3` | `0.960` / `0.770` / `0.640` | Text: primary, secondary, quiet |
| `--spark` | `oklch(0.720 0.150 275)` | The accent, as text and marks |
| `--spark-solid` | `oklch(0.560 0.190 275)` | The accent as a button fill (white text passes 4.5:1) |
| `--ok` / `--bad` | `oklch(0.780 0.130 160)` / `oklch(0.720 0.170 22)` | Success and added lines; denial and removed lines |

The accent has two forms because a colour light enough to read as text on a dark surface is too light to carry white text as a button fill.

![Light theme](images/screenshots/06-light-theme.png)

## Type and space

Geist for the interface and Geist Mono for code, commands and paths. Titles are Geist at weight 600 with slightly tight tracking.

| Style | Size | Use |
|---|---|---|
| Display | 40 / 600 | Launch headline |
| Title | 22 / 600 | Session and page titles |
| Prose | 15 / 1.65 | The agent's and the person's text |
| Control | 13 / 500 | Buttons, tool cards |
| Meta | 12 | Counts, times, secondary lines |
| Label | 11, capitals | Section labels |

Radii are 4, 6 and 8 pixels; the spacing unit is 4 pixels. Layout widths: sidebar 264, review panel 440, reading column as wide as the window allows.

## Motion

| Duration | Used for |
|---|---|
| 120 ms | Hover, press, focus |
| 200 to 320 ms | Toggles, chevrons turning, new timeline items rising 6 px |
| Spring (stiffness 380, damping 32) | Size and position only: cards expanding, the replay playhead |
| 1.1 s blink | The streaming caret |
| 1 s fill | The hold-to-approve button |

## Micro-interactions that are built

| Interaction | How |
|---|---|
| Streaming caret at the end of the last block | CSS on the last child |
| Shimmer on a running tool card | CSS gradient animation |
| Tool cards open and close with a spring | `motion` |
| Counters roll for tokens, cost and diff totals | `@number-flow/react` |
| Hold to approve destructive commands | Pointer and key hold, one second |
| Command palette | `cmdk` |
| Toasts for blocked actions and errors | `sonner` |
| Replay playhead and scrubber | `motion` with pointer capture |
| "Jump to latest" when scrolled away from a live stream | Scroll position |
| Copy buttons that confirm with a check | Clipboard API |
| Syntax highlighting in the diff and code blocks | Shiki, loaded on first use |

**Designed but not built:** resizable panes (`react-resizable-panels`), a virtualized timeline for very long sessions (`@tanstack/react-virtual`), a Monaco diff editor, a terminal view, and a drawn-in tick when a provider test passes.

## Screens

| Screen | File | Purpose |
|---|---|---|
| Launch | [`01-launch.png`](images/screenshots/01-launch.png) | Choose folder, agent and mode; see what was found |
| Approval | [`03-approval.png`](images/screenshots/03-approval.png) | Decide on an action with the exact change in front of you |
| Session | [`02-session.png`](images/screenshots/02-session.png) | Timeline, expanded commands, the diff |
| Replay | [`04-replay.png`](images/screenshots/04-replay.png) | Scrub through a finished session; inspect raw events |
| Settings | [`05-settings.png`](images/screenshots/05-settings.png) | Agents, keys, default mode, theme |
| Palette | [`07-command-palette.png`](images/screenshots/07-command-palette.png) | Jump anywhere from the keyboard |
| Benchmarks | [`08-benchmarks.png`](images/screenshots/08-benchmarks.png) | Compare runs |

## Accessibility

Controls are real buttons, links and inputs with accessible names; icon-only buttons are labelled. Focus is visible. The streaming timeline does not steal focus. Text colours were chosen to reach a 4.5:1 contrast ratio in the dark theme (worked out by hand, with the quiet text colour closest to the limit); the light theme was not measured. Colour is never the only signal: statuses also carry words and shapes. Animation respects `prefers-reduced-motion`. A full screen-reader audit was not done.
