import { readConfig } from "./config.js";

export function getPort(file, cb) {
  readConfig(file, (err, config) => (err ? cb(err) : cb(null, config.port)));
}
