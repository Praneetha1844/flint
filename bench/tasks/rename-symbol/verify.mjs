import { assert, check, listJs, load, read } from "../_lib.mjs";
await check(async () => {
  for (const f of listJs("src")) assert.ok(!read(f).includes("getUsr"), `${f} still mentions getUsr`);
  assert.equal(typeof (await load("src/user.js")).getUser, "function", "getUser is not exported from src/user.js");
  assert.equal((await load("src/greet.js")).greeting(7), "Hello, user-7");
  assert.equal((await load("src/label.js")).label(7), "7:user-7");
});
