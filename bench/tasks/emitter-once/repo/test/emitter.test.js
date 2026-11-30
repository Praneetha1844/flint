import assert from "node:assert/strict";
import test from "node:test";
import { Emitter } from "../src/emitter.js";

test("listeners run in order with the emitted arguments", () => {
  const e = new Emitter();
  const seen = [];
  e.on("x", (a) => seen.push("1:" + a)).on("x", (a) => seen.push("2:" + a));
  e.emit("x", 7);
  assert.deepEqual(seen, ["1:7", "2:7"]);
});

test("emitting an event nobody listens to is harmless", () => {
  new Emitter().emit("nothing");
});
