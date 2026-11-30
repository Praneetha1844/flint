import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { resolveInside } from "@flint/core";

const exec = promisify(execFile);

// The agent can edit files in the project, including .gitattributes. These settings stop git from running
// programs named in the repository's own config (fsmonitor, hooks, external diff and text converters) when Flint looks at it.
const SAFE_GIT = ["-c", "core.fsmonitor=false", "-c", "core.hooksPath=" + (process.platform === "win32" ? "NUL" : "/dev/null"), "-c", "core.pager=cat", "-c", "diff.external=", "--no-optional-locks"];

export type DiffLine = { kind: "hunk" | "ctx" | "add" | "del"; text: string; old?: number; new?: number };
export type FileChange = { path: string; status: "M" | "A" | "D"; added: number; removed: number; lines: DiffLine[] };

export function parseUnified(patch: string): DiffLine[] {
  const out: DiffLine[] = [];
  let o = 0;
  let n = 0;
  let inHunk = false;
  for (const line of patch.split("\n")) {
    const h = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/);
    if (h) {
      o = Number(h[1]);
      n = Number(h[2]);
      inHunk = true;
      out.push({ kind: "hunk", text: line });
    } else if (!inHunk) continue;
    else if (line.startsWith("+")) out.push({ kind: "add", text: line.slice(1), new: n++ });
    else if (line.startsWith("-")) out.push({ kind: "del", text: line.slice(1), old: o++ });
    else if (line.startsWith(" ")) out.push({ kind: "ctx", text: line.slice(1), old: o++, new: n++ });
  }
  return out;
}

/** What changed in the workspace, read from git. Returns isGit:false when the folder is not a repository. */
export async function workspaceChanges(workspace: string): Promise<{ isGit: boolean; files: FileChange[] }> {
  const git = (args: string[]) => exec("git", [...SAFE_GIT, "-C", workspace, ...args], { maxBuffer: 8_000_000, windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_EXTERNAL_DIFF: "" } });
  let status: string;
  try {
    status = (await git(["status", "--porcelain", "-z", "--untracked-files=all"])).stdout;
  } catch {
    return { isGit: false, files: [] };
  }
  const files: FileChange[] = [];
  for (const entry of status.split("\0").filter(Boolean).slice(0, 60)) {
    const code = entry.slice(0, 2);
    const file = entry.slice(3);
    if (code === "??") {
      const text = await readFile(await resolveInside(workspace, file), "utf8").catch(() => "");
      const lines = text.split("\n").slice(0, 400);
      files.push({ path: file, status: "A", added: lines.length, removed: 0, lines: [{ kind: "hunk", text: "@@ new file @@" }, ...lines.map((t, i): DiffLine => ({ kind: "add", text: t, new: i + 1 }))] });
    } else {
      const patch = (await git(["diff", "--no-color", "--no-ext-diff", "--no-textconv", "-U3", "HEAD", "--", file]).catch(() => ({ stdout: "" }))).stdout;
      const lines = parseUnified(patch);
      files.push({
        path: file,
        status: code.includes("D") ? "D" : code.includes("A") ? "A" : "M",
        added: lines.filter((l) => l.kind === "add").length,
        removed: lines.filter((l) => l.kind === "del").length,
        lines,
      });
    }
  }
  return { isGit: true, files: files.map((f) => ({ ...f, path: f.path.split(path.sep).join("/") })) };
}
