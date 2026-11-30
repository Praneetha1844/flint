// Builds a session log shaped like a real Claude Code run on Windows: long PowerShell commands, approvals,
// thinking, and a final answer with nested lists and a table. Usage: node make-long-session.mjs <out.jsonl>
import { writeFileSync } from "node:fs";

let t = 1_760_000_000_000;
const ev = (e, gap = 400) => JSON.stringify({ ts: (t += gap), ...e });
const ws = String.raw`C:\Users\dev\Downloads\pp_resume`;
const long1 = "Get-ChildItem -Force | Select-Object Mode, Length, LastWriteTime, Name | Format-Table -AutoSize";
const long2 = String.raw`$ex='node_modules|\\\.git\\|\\\.next\\|__pycache__|\\\.venv\\|\\venv\\|\\dist\\|\\build\\'; Get-ChildItem -Recurse -File -Force | Where-Object { $_.FullName -notmatch $ex } | ForEach-Object { $_.FullName.Substring((Get-Location).Path.Length+1) } | Out-String -Width 300`;
const long3 = String.raw`$f = Get-Content 'C:\Users\dev\.claude\projects\C--Users-dev-Downloads-pp-resume\9dcdfcbe-f7e5-4321-b1bb-5ff15b474920\tool-results\b37096qg6.txt' | Where-Object { $_.Trim() }; "TOTAL: $($f.Count)"; "--- files outside projects\ ---"; $f | Where-Object { $_ -notlike 'projects\*' }; "--- file count per project ---"; $f | Where-Object { $_ -like 'projects\*' } | Group-Object { ($_ -split '\\')[1] } | Select-Object Count, Name | Format-Table -AutoSize | Out-String`;

const projects = [["Streamforge", 95], ["CodeRefactor", 83], ["praneethap", 68], ["Planlens", 62], ["instaclone", 59], ["AI_video_generator", 57], ["Packetscape", 56], ["Graphlore", 51], ["Driftwatch", 49], ["Vulnscope", 49], ["flappy", 40], ["portfolio", 36], ["tictactoe", 16], ["Calci", 12], ["Basic-Portfolio", 4]];
const answer = `${ws} has 797 files. That count leaves out node_modules, .git, .next, dist, build, venv and __pycache__.

**Outside \`projects/\` (22 files)**

- \`docs/\`: github_plan.md, masters_applications.md, portfolio_and_projects_strategy.md
- \`output/\`: Praneetha_Resume__ediss_.pdf
- \`resume/\`:
  - README.md
  - base/resume.tex
  - tailored/{codas,deai,ediss,emai}/main.tex
- \`sources/\`:
  - btech memos.pdf
  - linkedin_profile.pdf
- \`tracker/\`: Erasmundus_Research.xlsx

**Inside \`projects/\` (775 files across 19 projects)**

| Project | Files |
|---|---|
${projects.map(([n, c]) => `| ${n} | ${c} |`).join("\n")}

I haven't printed all 775 project file paths. The full list is saved in a results file, and I can list any one project in full if you want.

Skipped: dependency and build folders (listed above). Dotfiles are included.`;

const out = [
  ev({ type: "session_start", sessionId: "s_longdemo", backend: "claude-code", workspace: ws, mode: "ask" }),
  ev({ type: "user_message", text: "list all the files" }),
  ev({ type: "tool_call", id: "t1", name: "PowerShell", input: { command: long1 } }),
  ev({ type: "approval_request", id: "a1", tool: "bash", summary: long1 }),
  ev({ type: "approval_response", id: "a1", decision: "once" }, 1500),
  ev({ type: "tool_result", id: "t1", output: "Mode   Length LastWriteTime  Name\n----   ------ -------------  ----\nd----         11/2/2026 9:14 AM  docs\nd----         11/2/2026 9:14 AM  projects\nd----         11/2/2026 9:14 AM  resume" }, 850),
  ev({ type: "thinking", text: "The top level only has directories, so I'll list the files inside them. I'm skipping node_modules, .git and similar bulk folders." }),
  ev({ type: "tool_call", id: "t2", name: "PowerShell", input: { command: long2 } }),
  ev({ type: "approval_request", id: "a2", tool: "bash", summary: long2 }),
  ev({ type: "approval_response", id: "a2", decision: "once" }, 2000),
  ev({ type: "tool_result", id: "t2", output: "docs\\github_plan.md\ndocs\\masters_applications.md\nprojects\\Streamforge\\README.md\n… (36 KB of output saved to a results file)" }, 4800),
  ev({ type: "thinking", text: "The full list is about 36 KB, so I'll summarize it by folder." }),
  ev({ type: "tool_call", id: "t3", name: "PowerShell", input: { command: long3 } }),
  ev({ type: "approval_request", id: "a3", tool: "bash", summary: long3 }),
  ev({ type: "approval_response", id: "a3", decision: "once" }, 1800),
  ev({ type: "tool_result", id: "t3", output: "TOTAL: 797\n--- files outside projects\\ ---\ndocs\\github_plan.md\n--- file count per project ---\n\nCount Name\n----- ----\n   95 Streamforge\n   83 CodeRefactor" }, 2400),
  ...answer.match(/[\s\S]{1,60}/g).map((c) => ev({ type: "text_delta", text: c }, 30)),
  ev({ type: "usage", inputTokens: 52000, outputTokens: 1400, costUsd: 0.21 }),
  ev({ type: "done", reason: "complete" }),
];
writeFileSync(process.argv[2], out.join("\n") + "\n");
console.log("wrote", out.length, "events");
