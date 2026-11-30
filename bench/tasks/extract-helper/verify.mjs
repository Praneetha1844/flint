import { assert, check, load, read } from "../_lib.mjs";
await check(async () => {
  const f = await load("src/format.js");
  assert.equal(f.formatPrice(1999), "$19.99");
  assert.equal((await load("src/cart.js")).cartLine("Pen", 250), "Pen: $2.50");
  assert.equal((await load("src/invoice.js")).invoiceTotal([{ cents: 100 }, { cents: 250 }]), "Total: $3.50");
  assert.ok(!read("src/cart.js").includes("toFixed"), "cart.js still formats prices itself");
  assert.ok(!read("src/invoice.js").includes("toFixed"), "invoice.js still formats prices itself");
});
