import path from "node:path";
import { assert, check, load, ws } from "../_lib.mjs";
await check(async () => {
  const good = path.join(ws, "data/config.json");
  const bad = path.join(ws, "data/bad.json");
  const { readConfig } = await load("src/config.js");
  const p = readConfig(good);
  assert.ok(p && typeof p.then === "function", "readConfig must return a promise");
  assert.deepEqual(await p, { port: 8080 });
  await assert.rejects(() => readConfig(bad));
  await assert.rejects(() => readConfig(path.join(ws, "data/missing.json")));
  const { getPort } = await load("src/app.js");
  assert.equal(await getPort(good), 8080);
});
