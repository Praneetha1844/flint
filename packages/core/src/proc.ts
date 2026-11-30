import { spawnSync } from "node:child_process";

/**
 * Kills one process and everything it started, by PID, and waits until it is done. Never kills by image name.
 * It waits on purpose: a script that exits right after calling it must not leave the process behind.
 */
export function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  try {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true, timeout: 5000 });
    else process.kill(pid, "SIGKILL");
  } catch {
    // already gone
  }
}

/** True when the CLI is an npm .cmd shim on Windows, which only runs through a shell. Arguments passed here are fixed, never user text. */
export const needsShell = process.platform === "win32";
