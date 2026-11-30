import { mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveInside } from "./workspace";

let base: string;
let root: string;
let outside: string;

beforeAll(async () => {
  base = await realpath(await mkdtemp(path.join(tmpdir(), "flint-ws-")));
  root = path.join(base, "project");
  outside = path.join(base, "secret");
  await mkdir(path.join(root, "src"), { recursive: true });
  await mkdir(outside);
});
afterAll(() => rm(base, { recursive: true, force: true }));

describe("resolveInside", () => {
  it("accepts existing and not-yet-existing paths inside the workspace", async () => {
    expect(await resolveInside(root, "src")).toBe(path.join(root, "src"));
    expect(await resolveInside(root, "src/new/file.ts")).toBe(path.join(root, "src", "new", "file.ts"));
  });

  it("rejects .. escapes and absolute paths elsewhere", async () => {
    await expect(resolveInside(root, "../secret/x.txt")).rejects.toThrow(/outside the workspace/);
    await expect(resolveInside(root, "src/../../secret")).rejects.toThrow(/outside the workspace/);
    await expect(resolveInside(root, outside)).rejects.toThrow(/outside the workspace/);
  });

  it("rejects a link inside the workspace that points outside", async () => {
    const link = path.join(root, "escape");
    try {
      await symlink(outside, link, "junction"); // junctions need no admin rights on Windows
    } catch {
      return; // cannot create links in this environment; nothing to assert
    }
    await expect(resolveInside(root, "escape/x.txt")).rejects.toThrow(/outside the workspace/);
  });
});
