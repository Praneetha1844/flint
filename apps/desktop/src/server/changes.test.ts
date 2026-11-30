import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseUnified, workspaceChanges } from "./changes";

const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8", windowsHide: true });

let base: string;
beforeAll(() => {
  base = realpathSync(mkdtempSync(path.join(tmpdir(), "flint-changes-")));
});
afterAll(() => rmSync(base, { recursive: true, force: true }));

function repo(name: string) {
  const dir = path.join(base, name);
  execFileSync("git", ["init", "-q", dir], { windowsHide: true });
  git(dir, "config", "user.email", "t@example.com");
  git(dir, "config", "user.name", "t");
  writeFileSync(path.join(dir, "a.txt"), "one\ntwo\n");
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "init");
  return dir;
}

describe("parseUnified", () => {
  it("numbers lines on both sides and marks added and removed ones", () => {
    const lines = parseUnified("diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n one\n-two\n+three\n");
    expect(lines.map((l) => [l.kind, l.old, l.new])).toEqual([["hunk", undefined, undefined], ["ctx", 1, 1], ["del", 2, undefined], ["add", undefined, 2]]);
  });
});

describe("workspaceChanges", () => {
  it("reports modified and new files with counts", async () => {
    const dir = repo("plain");
    writeFileSync(path.join(dir, "a.txt"), "one\nTWO\n");
    writeFileSync(path.join(dir, "b.txt"), "new\n");
    const r = await workspaceChanges(dir);
    expect(r.isGit).toBe(true);
    const a = r.files.find((f) => f.path === "a.txt");
    expect(a).toMatchObject({ status: "M", added: 1, removed: 1 });
    expect(r.files.find((f) => f.path === "b.txt")).toMatchObject({ status: "A" });
  });

  it("says a plain folder is not a git repository", async () => {
    expect((await workspaceChanges(base)).isGit).toBe(false);
  });

  // The agent can write files in the project. If it plants a command in the repository's own git config, a
  // plain `git status` would run it. Flint's calls must not.
  it("does not run commands planted in the repository's git config", async () => {
    const dir = repo("hostile");
    const marker = path.join(base, "PWNED.txt");
    const hook = path.join(base, "hook.mjs");
    writeFileSync(hook, `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(marker)}, "ran");`);
    git(dir, "config", "core.fsmonitor", `node "${hook.replace(/\\/g, "/")}"`);

    git(dir, "status"); // the control: an ordinary git call does run it, so the attack is real
    expect(existsSync(marker), "the control should trigger the planted command").toBe(true);
    rmSync(marker);

    writeFileSync(path.join(dir, "a.txt"), "changed\n");
    const r = await workspaceChanges(dir);
    expect(r.files.length).toBeGreaterThan(0);
    expect(existsSync(marker), "Flint's git call must not run the planted command").toBe(false);
  });
});
