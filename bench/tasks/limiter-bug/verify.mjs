import { assert, check, load } from "../_lib.mjs";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
await check(async () => {
  const { mapLimit } = await load("src/limiter.js");
  assert.deepEqual(await mapLimit([], 3, async (x) => x), []);

  let active = 0;
  let peak = 0;
  const delays = [40, 5, 25, 1, 30, 10, 2, 20];
  const out = await mapLimit(delays, 3, async (d, i) => {
    active++;
    peak = Math.max(peak, active);
    await wait(d);
    active--;
    return `${d}`;
  });
  assert.deepEqual(out, delays.map(String), "results must keep input order");
  assert.equal(peak, 3, "exactly limit calls must run at once");

  const started = [];
  await assert.rejects(
    mapLimit([0, 1, 2, 3, 4, 5, 6, 7], 2, async (x) => {
      started.push(x);
      if (x === 1) {
        await wait(5);
        throw new Error("boom");
      }
      await wait(40);
      return x;
    }),
    /boom/,
  );
  await wait(120);
  assert.deepEqual(started, [0, 1], "no item may start after a failure");

  for (const bad of [0, -2, 1.5, "3", undefined]) await assert.rejects(mapLimit([1], bad, async (x) => x), RangeError, `limit ${String(bad)}`);
  assert.deepEqual(await mapLimit([1, 2, 3], 10, async (x) => x * 2), [2, 4, 6], "limit larger than items is fine");
});
