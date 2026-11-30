import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // The app imports with "@/..." (set in apps/desktop/tsconfig.json); tests need the same mapping.
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "apps/desktop/src") } },
  // bench/tasks holds sample projects that are test subjects, not tests of Flint itself.
  test: { exclude: ["**/node_modules/**", "**/.next/**", "bench/tasks/**"] },
});
