import { readFile } from "node:fs/promises";

export async function readConfig(file) {
  return JSON.parse(await readFile(file, "utf8"));
}
