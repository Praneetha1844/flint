import { spawn } from "node:child_process";

/** Kills one process and everything it started, by PID. Never kills by image name. */
export function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  try {
    if (process.platform === "win32") spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { windowsHide: true });
    else process.kill(pid, "SIGKILL");
  } catch {
    // already gone
  }
}

/** True when the CLI is an npm .cmd shim on Windows, which only runs through a shell. Arguments passed here are fixed, never user text. */
export const needsShell = process.platform === "win32";
