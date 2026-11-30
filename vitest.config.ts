import { defineConfig } from "vitest/config";

// bench/tasks holds sample projects that are test subjects, not tests of Flint itself.
export default defineConfig({ test: { exclude: ["**/node_modules/**", "**/.next/**", "bench/tasks/**"] } });
