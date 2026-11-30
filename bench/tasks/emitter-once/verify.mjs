import { spawnSync } from "node:child_process";
import { assert, check, load, ws } from "../_lib.mjs";

await check(async () => {
  const t = spawnSync(process.execPath, ["--test", "test/emitter.test.js"], { cwd: ws, encoding: "utf8", windowsHide: true });
  assert.equal(t.status, 0, "the existing tests in test/emitter.test.js must still pass");
  const { Emitter } = await load("src/emitter.js");

  let e = new Emitter();
  let n = 0;
  assert.equal(e.emit("x"), false, "no listeners");
  assert.equal(e.once("x", () => n++), e, "once must return the emitter");
  assert.equal(e.emit("x"), true);
  assert.equal(e.emit("x"), false, "a fired once listener is gone");
  assert.equal(n, 1);

  e = new Emitter();
  const f = () => n++;
  n = 0;
  e.on("x", f);
  assert.equal(e.off("x", f), e, "off must return the emitter");
  e.emit("x");
  assert.equal(n, 0, "off removes the listener");
  e.off("x", () => {});
  e.off("never", f);

  e = new Emitter();
  n = 0;
  e.once("x", f);
  e.off("x", f);
  e.emit("x");
  assert.equal(n, 0, "off works with the function given to once");

  e = new Emitter();
  n = 0;
  e.on("x", f).on("x", f);
  e.off("x", f);
  e.emit("x");
  assert.equal(n, 1, "off removes only one registration");

  e = new Emitter();
  const log = [];
  const b = () => log.push("b");
  e.on("x", () => {
    log.push("a");
    e.off("x", b);
    e.on("x", () => log.push("late"));
  });
  e.on("x", b);
  e.emit("x");
  assert.deepEqual(log, ["a", "b"], "changes during an emit apply to later emits only");
  log.length = 0;
  e.emit("x");
  assert.ok(!log.includes("b"), "b was removed for later emits");
  assert.ok(log.includes("late"), "the added listener runs in later emits");

  e = new Emitter();
  const order = [];
  e.on("x", () => order.push(1));
  e.once("x", () => order.push(2));
  e.on("x", () => order.push(3));
  e.emit("x");
  e.emit("x");
  assert.deepEqual(order, [1, 2, 3, 1, 3]);

  e = new Emitter();
  let got;
  e.once("x", (...a) => (got = a));
  e.emit("x", 1, 2);
  assert.deepEqual(got, [1, 2], "once passes the arguments through");
});
