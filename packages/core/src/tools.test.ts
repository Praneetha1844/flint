import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FlintEvent } from "./events";
import { createTools } from "./tools";

let root: string;
const events: FlintEvent[] = [];
const opts = { toolCallId: "t", messages: [] } as never;
const allow = async () => null;

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), "flint-tools-")));
  await mkdir(path.join(root, "src"));
  await writeFile(path.join(root, "src", "a.ts"), "one\ntwo\nthree\ntwo\n");
  await writeFile(path.join(root, "bin.dat"), Buffer.from([1, 2, 0, 3]));
});
afterAll(() => rm(root, { recursive: true, force: true }));

const tools = () => createTools({ workspace: root, gate: allow, emit: (e) => events.push(e) });

describe("file tools", () => {
  it("read_file returns numbered lines and honours offset and limit", async () => {
    const out = await tools().read_file.execute!({ path: "src/a.ts", offset: 2, limit: 2 }, opts);
    expect(out).toBe("2\ttwo\n3\tthree");
  });

  it("write_file creates parent folders", async () => {
    await tools().write_file.execute!({ path: "deep/er/b.txt", content: "hi" }, opts);
    expect(await readFile(path.join(root, "deep", "er", "b.txt"), "utf8")).toBe("hi");
  });

  it("edit_file replaces a unique match", async () => {
    await tools().edit_file.execute!({ path: "src/a.ts", old_string: "three", new_string: "3" }, opts);
    expect(await readFile(path.join(root, "src", "a.ts"), "utf8")).toBe("one\ntwo\n3\ntwo\n");
  });

  it("edit_file refuses an ambiguous or missing match instead of guessing", async () => {
    await expect(tools().edit_file.execute!({ path: "src/a.ts", old_string: "two", new_string: "2" }, opts)).rejects.toThrow(/matches 2 times/);
    await expect(tools().edit_file.execute!({ path: "src/a.ts", old_string: "zzz", new_string: "2" }, opts)).rejects.toThrow(/not found/);
  });

  it("edit_file replace_all replaces every match and keeps $ patterns literal", async () => {
    await tools().edit_file.execute!({ path: "src/a.ts", old_string: "two", new_string: "$&2", replace_all: true }, opts);
    expect(await readFile(path.join(root, "src", "a.ts"), "utf8")).toBe("one\n$&2\n3\n$&2\n");
  });

  it("refuses paths outside the workspace", async () => {
    await expect(tools().read_file.execute!({ path: "../outside.txt" }, opts)).rejects.toThrow(/outside the workspace/);
    await expect(tools().write_file.execute!({ path: "../outside.txt", content: "x" }, opts)).rejects.toThrow(/outside the workspace/);
  });

  it("list_dir marks folders and grep finds lines and skips binary files", async () => {
    expect(await tools().list_dir.execute!({ path: "." }, opts)).toContain("src/");
    expect(await tools().grep.execute!({ pattern: "^3$", path: "." }, opts)).toBe("src/a.ts:3: 3");
    expect(await tools().grep.execute!({ pattern: "\\x02", path: "." }, opts)).toBe("No matches.");
  });
});

describe("bash", () => {
  it("runs in the workspace and reports the exit code", async () => {
    const out = (await tools().bash.execute!({ command: "echo flint-ok" }, opts)) as string;
    expect(out).toContain("flint-ok");
    expect(out).toContain("[exit 0]");
  });

  it("reports a failing command's exit code", async () => {
    expect(await tools().bash.execute!({ command: "exit 3" }, opts)).toContain("[exit 3]");
  });

  it("kills a command that runs past the timeout", async () => {
    const sleep = process.platform === "win32" ? "Start-Sleep -Seconds 30" : "sleep 30";
    const started = Date.now();
    const out = (await tools().bash.execute!({ command: sleep, timeout_ms: 1000 }, opts)) as string;
    expect(out).toContain("timed out");
    expect(Date.now() - started).toBeLessThan(15_000);
  }, 20_000);

  it("does not run when the gate refuses", async () => {
    const t = createTools({ workspace: root, gate: async () => "The user denied this action.", emit: () => {} });
    await expect(t.bash.execute!({ command: "echo should-not-run" }, opts)).rejects.toThrow(/denied/);
  });

  it("todo_write emits a todo_update event", async () => {
    await tools().todo_write.execute!({ todos: [{ content: "x", status: "pending" }] }, opts);
    expect(events).toContainEqual({ type: "todo_update", todos: [{ content: "x", status: "pending" }] });
  });
});
