import type { ApprovalBroker } from "./approvals";
import type { FlintEvent, PermissionMode } from "./events";

// shortcut: pattern matching on the command string, not a shell parser. Aliases and
// indirection can slip past it. Upgrade to a real parser or OS-level sandbox if this ships widely.
const DENY: Array<[RegExp, string]> = [
  [/\brm\s+(?:(?:-[A-Za-z]*[rR][A-Za-z]*|--recursive)\s+)+(?:-\S+\s+)*(?:\/\*?|~\/?|\$HOME\/?|\*)(?:\s|$)/, "recursive delete of a root or home folder"],
  [/\bRemove-Item\b[^\n]*-Recurse[^\n]*\s(?:[A-Za-z]:\\?|\\|~)(?:\s|$)/i, "recursive delete of a drive or home folder"],
  [/\bgit\s+push\b[^\n]*(?:--force\b|--force-with-lease\b|\s-f\b)/, "force push"],
  [/\b(?:mkfs|fdisk|diskpart)\b/i, "disk partitioning or formatting"],
  [/\bformat\s+[A-Za-z]:/i, "formatting a drive"],
  [/\bdd\b[^\n]*\bof=\/dev\//, "writing to a device"],
  [/:\(\)\s*\{[^}]*\|[^}]*&\s*\}\s*;/, "fork bomb"],
  [/\b(?:curl|wget|iwr|Invoke-WebRequest)\b[^|\n]*\|\s*(?:sh|bash|iex|Invoke-Expression)\b/i, "piping a download into a shell"],
];

/** True when a path points into a git repository's internals. Editing .git/config or .git/hooks can make git run commands later. */
export function isGitInternal(p: unknown): boolean {
  return typeof p === "string" && p.split(/[\\/]+/).some((seg) => seg.toLowerCase() === ".git");
}

/** Hard block, applied in every mode. Returns why, or null when the call is not on the list. */
export function denyReason(tool: string, input: unknown): string | null {
  if (tool === "write_file" || tool === "edit_file") {
    const i = (input ?? {}) as { path?: unknown; file_path?: unknown; notebook_path?: unknown };
    return isGitInternal(i.path ?? i.file_path ?? i.notebook_path) ? "changing git internals (the .git folder)" : null;
  }
  if (tool !== "bash") return null;
  const command = (input as { command?: unknown })?.command;
  if (typeof command !== "string") return null;
  for (const [re, why] of DENY) if (re.test(command)) return why;
  return null;
}

const READ_ONLY = new Set(["read_file", "list_dir", "grep", "todo_write"]);
const EDITS = new Set(["write_file", "edit_file"]);

export function needsApproval(mode: PermissionMode, tool: string): boolean {
  if (READ_ONLY.has(tool)) return false;
  if (mode === "auto") return false;
  if (mode === "auto-edit") return !EDITS.has(tool);
  return true;
}

export type Gate = (tool: string, input: unknown, summary: string, detail?: string) => Promise<string | null>;

/** A short +/- preview of a change for the approval card. Not a real diff: old lines first, then new lines. */
export function changeDetail(oldText: string | undefined, newText: string, maxLines = 60): string {
  const lines = [
    ...(oldText ? oldText.split("\n").map((l) => `-${l}`) : []),
    ...newText.split("\n").map((l) => `+${l}`),
  ];
  return lines.slice(0, maxLines).join("\n") + (lines.length > maxLines ? `\n… ${lines.length - maxLines} more lines` : "");
}

/** Returns null when the call may run, or a message explaining why it may not. */
export function createGate(deps: {
  mode: PermissionMode;
  broker: ApprovalBroker;
  emit: (e: FlintEvent) => void;
  newId: () => string;
}): Gate {
  const always = new Set<string>();
  return async (tool, input, summary, detail) => {
    const reason = denyReason(tool, input);
    if (reason) {
      deps.emit({ type: "blocked", tool, summary, reason });
      return `Blocked: ${reason}. This is never allowed.`;
    }
    if (!needsApproval(deps.mode, tool)) return null;

    const command = (input as { command?: unknown })?.command;
    const key = tool === "bash" && typeof command === "string" ? `bash:${command.trim().split(/\s+/)[0]}` : tool;
    if (always.has(key)) return null;

    const id = deps.newId();
    const answer = deps.broker.request(id); // register before emitting so a fast reply is never lost
    deps.emit({ type: "approval_request", id, tool, summary, ...(detail ? { detail } : {}) });
    const decision = await answer;
    deps.emit({ type: "approval_response", id, decision });
    if (decision === "deny") return "The user denied this action.";
    if (decision === "always") always.add(key);
    return null;
  };
}
