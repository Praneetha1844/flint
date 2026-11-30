import { spawn } from "node:child_process";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { tool } from "ai";
import { z } from "zod";
import type { FlintEvent } from "./events";
import type { Gate } from "./permissions";
import { resolveInside } from "./workspace";

const MAX_FILE_BYTES = 1_000_000;
const MAX_OUTPUT = 64 * 1024;
const SKIP_DIRS = new Set(["node_modules", ".git", ".next", "dist", "out"]);

export interface ToolContext {
  workspace: string;
  gate: Gate;
  emit: (e: FlintEvent) => void;
  signal?: AbortSignal;
}

function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true });
  else process.kill(pid, "SIGKILL");
}

function runShell(command: string, cwd: string, timeoutMs: number, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve) => {
    const win = process.platform === "win32";
    const child = spawn(win ? "powershell.exe" : "/bin/sh", win ? ["-NoProfile", "-Command", command] : ["-c", command], {
      cwd,
      windowsHide: true,
    });
    let out = "";
    let truncated = false;
    let note = "";
    const onData = (b: Buffer) => {
      if (out.length < MAX_OUTPUT) out += b.toString();
      else truncated = true;
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    const timer = setTimeout(() => {
      note = `\n[timed out after ${timeoutMs / 1000}s]`;
      killTree(child.pid);
    }, timeoutMs);
    signal?.addEventListener("abort", () => killTree(child.pid), { once: true });
    const finish = (code: number | null) => {
      clearTimeout(timer);
      resolve(`${out.slice(0, MAX_OUTPUT)}${truncated ? "\n[output truncated at 64 KB]" : ""}${note}\n[exit ${code}]`);
    };
    child.on("error", (e) => {
      out += String(e);
      finish(null);
    });
    child.on("close", finish);
  });
}

async function* walk(dir: string, depth: number): AsyncGenerator<{ file: string; isDir: boolean }> {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = path.join(dir, e.name);
    yield { file: full, isDir: e.isDirectory() };
    if (e.isDirectory() && depth > 0) yield* walk(full, depth - 1);
  }
}

export function createTools(ctx: ToolContext) {
  // Forward slashes everywhere so the model sees one path style on every OS.
  const rel = (p: string) => path.relative(ctx.workspace, p).split(path.sep).join("/") || ".";
  // Gate first, then run. Failures throw so the model sees an error result, not a fake success.
  const guarded = async (name: string, input: unknown, summary: string, run: () => Promise<string>) => {
    const denied = await ctx.gate(name, input, summary);
    if (denied) throw new Error(denied);
    return run();
  };

  return {
    read_file: tool({
      description: "Read a text file in the workspace. Returns numbered lines.",
      inputSchema: z.object({
        path: z.string(),
        offset: z.number().int().min(1).optional().describe("First line to return, 1-based"),
        limit: z.number().int().min(1).max(2000).optional().describe("Number of lines, default 2000"),
      }),
      execute: (i) =>
        guarded("read_file", i, `Read ${i.path}`, async () => {
          const file = await resolveInside(ctx.workspace, i.path);
          if ((await stat(file)).size > MAX_FILE_BYTES) throw new Error("File is larger than 1 MB; use grep or read it in parts with a shell command.");
          const lines = (await readFile(file, "utf8")).split("\n");
          const start = (i.offset ?? 1) - 1;
          return lines
            .slice(start, start + (i.limit ?? 2000))
            .map((l, n) => `${start + n + 1}\t${l}`)
            .join("\n");
        }),
    }),

    write_file: tool({
      description: "Create or overwrite a file in the workspace. Parent folders are created.",
      inputSchema: z.object({ path: z.string(), content: z.string() }),
      execute: (i) =>
        guarded("write_file", i, `Write ${i.path}`, async () => {
          const file = await resolveInside(ctx.workspace, i.path);
          await mkdir(path.dirname(file), { recursive: true });
          await writeFile(file, i.content);
          return `Wrote ${Buffer.byteLength(i.content)} bytes to ${rel(file)}`;
        }),
    }),

    edit_file: tool({
      description: "Replace an exact string in a file. old_string must match exactly once unless replace_all is true.",
      inputSchema: z.object({
        path: z.string(),
        old_string: z.string().min(1),
        new_string: z.string(),
        replace_all: z.boolean().optional(),
      }),
      execute: (i) =>
        guarded("edit_file", i, `Edit ${i.path}`, async () => {
          const file = await resolveInside(ctx.workspace, i.path);
          const text = await readFile(file, "utf8");
          const count = text.split(i.old_string).length - 1;
          if (count === 0) throw new Error("old_string was not found in the file.");
          if (count > 1 && !i.replace_all) throw new Error(`old_string matches ${count} times. Add surrounding context, or set replace_all.`);
          await writeFile(file, text.split(i.old_string).join(i.new_string));
          const lines = (s: string) => s.split("\n").length;
          return `Edited ${rel(file)}: ${count} replacement${count > 1 ? "s" : ""} (+${lines(i.new_string) * count} −${lines(i.old_string) * count} lines)`;
        }),
    }),

    list_dir: tool({
      description: "List a folder in the workspace. Folders end with /. node_modules and .git are skipped.",
      inputSchema: z.object({ path: z.string().default("."), recursive: z.boolean().optional().describe("Go 3 levels deep") }),
      execute: (i) =>
        guarded("list_dir", i, `List ${i.path}`, async () => {
          const dir = await resolveInside(ctx.workspace, i.path);
          const out: string[] = [];
          for await (const e of walk(dir, i.recursive ? 2 : 0)) {
            out.push(path.relative(dir, e.file).split(path.sep).join("/") + (e.isDir ? "/" : ""));
            if (out.length >= 500) return out.join("\n") + "\n[truncated at 500 entries]";
          }
          return out.join("\n") || "(empty)";
        }),
    }),

    grep: tool({
      description: "Search file contents with a JavaScript regular expression. Returns file:line: text.",
      inputSchema: z.object({ pattern: z.string(), path: z.string().default(".") }),
      execute: (i) =>
        guarded("grep", i, `Search "${i.pattern}" in ${i.path}`, async () => {
          const re = new RegExp(i.pattern);
          const root = await resolveInside(ctx.workspace, i.path);
          const hits: string[] = [];
          const files = (await stat(root)).isDirectory() ? walk(root, 20) : (async function* () { yield { file: root, isDir: false }; })();
          for await (const f of files) {
            if (f.isDir) continue;
            const buf = await readFile(f.file).catch(() => null);
            if (!buf || buf.length > MAX_FILE_BYTES || buf.includes(0)) continue; // skip binary and huge files
            buf.toString("utf8").split("\n").forEach((line, n) => {
              if (hits.length < 200 && re.test(line)) hits.push(`${rel(f.file)}:${n + 1}: ${line.slice(0, 200)}`);
            });
            if (hits.length >= 200) return hits.join("\n") + "\n[truncated at 200 matches]";
          }
          return hits.join("\n") || "No matches.";
        }),
    }),

    bash: tool({
      description: `Run a shell command in the workspace (${process.platform === "win32" ? "PowerShell" : "sh"}). Output is capped at 64 KB.`,
      inputSchema: z.object({ command: z.string().min(1), timeout_ms: z.number().int().min(1000).max(120_000).optional() }),
      execute: (i) => guarded("bash", i, i.command, () => runShell(i.command, ctx.workspace, i.timeout_ms ?? 120_000, ctx.signal)),
    }),

    todo_write: tool({
      description: "Publish the current plan so the user can follow along. Replaces the previous list.",
      inputSchema: z.object({
        todos: z.array(z.object({ content: z.string(), status: z.enum(["pending", "in_progress", "done"]) })),
      }),
      execute: (i) =>
        guarded("todo_write", i, "Update plan", async () => {
          ctx.emit({ type: "todo_update", todos: i.todos });
          return "Plan updated.";
        }),
    }),
  };
}
