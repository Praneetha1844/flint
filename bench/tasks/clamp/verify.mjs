import { assert, check, load } from "../_lib.mjs";
await check(async () => {
  const m = await load("src/math.js");
  assert.equal(m.add(2, 3), 5, "add must keep working");
  assert.equal(typeof m.clamp, "function", "clamp is not exported");
  assert.equal(m.clamp(5, 0, 3), 3);
  assert.equal(m.clamp(-1, 0, 3), 0);
  assert.equal(m.clamp(2, 0, 3), 2);
});
