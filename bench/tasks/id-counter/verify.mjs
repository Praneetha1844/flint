import { assert, check, load } from "../_lib.mjs";
await check(async () => {
  const { nextId } = await load("src/ids.js");
  assert.equal(nextId("a"), "a-1");
  assert.equal(nextId("b"), "b-1");
  assert.equal(nextId("a"), "a-2");
  assert.equal(nextId("b"), "b-2");
});
