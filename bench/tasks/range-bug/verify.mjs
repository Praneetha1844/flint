import { assert, check, load } from "../_lib.mjs";
await check(async () => {
  const { range } = await load("src/range.js");
  assert.deepEqual(range(1, 3), [1, 2, 3]);
  assert.deepEqual(range(5, 5), [5]);
  assert.deepEqual(range(3, 1), []);
});
