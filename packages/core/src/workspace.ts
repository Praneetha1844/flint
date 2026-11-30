import { realpath } from "node:fs/promises";
import path from "node:path";

/**
 * Resolves `p` against the workspace root and refuses anything that lands outside it,
 * including through `..`, absolute paths, and symlinks or junctions. The target may not exist yet.
 */
export async function resolveInside(root: string, p: string): Promise<string> {
  const rootReal = await realpath(root);
  const abs = path.resolve(rootReal, p);

  // Resolve links on the deepest ancestor that exists, then re-attach the missing tail.
  let probe = abs;
  let full: string | undefined;
  while (full === undefined) {
    try {
      full = path.join(await realpath(probe), path.relative(probe, abs));
    } catch {
      const parent = path.dirname(probe);
      if (parent === probe) throw new Error(`Cannot resolve path: ${p}`);
      probe = parent;
    }
  }

  const rel = path.relative(rootReal, full);
  if (rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) {
    throw new Error(`Path is outside the workspace: ${p}`);
  }
  return full;
}
