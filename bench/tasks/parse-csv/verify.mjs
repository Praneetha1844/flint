import { assert, check, load } from "../_lib.mjs";
await check(async () => {
  const { parseCsv } = await load("src/csv.js");
  assert.deepEqual(parseCsv("a,b\nc,d\n"), [["a", "b"], ["c", "d"]]);
  assert.deepEqual(parseCsv('x,"y,z"\r\n1,2'), [["x", "y,z"], ["1", "2"]]);
  assert.deepEqual(parseCsv('"say ""hi""",ok'), [['say "hi"', "ok"]]);
  assert.deepEqual(parseCsv('"line1\nline2",b'), [["line1\nline2", "b"]]);
  assert.deepEqual(parseCsv("a,,c"), [["a", "", "c"]]);
});
