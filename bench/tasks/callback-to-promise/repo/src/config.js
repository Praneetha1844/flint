import { readFile } from "node:fs";

export function readConfig(file, cb) {
  readFile(file, "utf8", (err, text) => {
    if (err) return cb(err);
    try {
      cb(null, JSON.parse(text));
    } catch (e) {
      cb(e);
    }
  });
}
