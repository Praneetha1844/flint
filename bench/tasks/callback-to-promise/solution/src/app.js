import { readConfig } from "./config.js";

export async function getPort(file) {
  return (await readConfig(file)).port;
}
