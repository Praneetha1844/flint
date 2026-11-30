import { assert, check, load } from "../_lib.mjs";
await check(async () => {
  const { slugify } = await load("src/slug.js");
  assert.equal(slugify("  Hello, World!  "), "hello-world");
  assert.equal(slugify("a--b__c"), "a-b-c");
  assert.equal(slugify("---x---"), "x");
  assert.equal(slugify("Ünï 42"), "n-42");
  assert.equal(slugify(""), "");
});
