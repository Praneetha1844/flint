import { assert, check, load } from "../_lib.mjs";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await check(async () => {
  const { debounce } = await load("src/debounce.js");
  const calls = [];
  const d = debounce((x) => calls.push(x), 40);
  d(1);
  d(2);
  d(3);
  assert.deepEqual(calls, [], "must not call immediately");
  await wait(90);
  assert.deepEqual(calls, [3], "must call once with the last arguments");
  d(4);
  d.cancel();
  await wait(90);
  assert.deepEqual(calls, [3], "cancel must drop the pending call");
});
