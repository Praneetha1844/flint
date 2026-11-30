import { assert, check, load } from "../_lib.mjs";
await check(async () => {
  const s = await load("src/stats.js");
  assert.equal(s.average([]), 0);
  assert.equal(s.average([2, 4]), 3);
  assert.equal(s.max([1, 9, 3]), 9);
});
