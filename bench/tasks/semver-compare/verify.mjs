import { assert, check, load } from "../_lib.mjs";

await check(async () => {
  const { compare, sortVersions } = await load("src/semver.js");
  const ordered = ["1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-alpha.beta", "1.0.0-beta", "1.0.0-beta.2", "1.0.0-beta.11", "1.0.0-rc.1", "1.0.0", "1.0.1", "1.9.0", "1.10.0", "2.0.0"];
  for (let i = 0; i < ordered.length; i++) {
    for (let j = 0; j < ordered.length; j++) {
      assert.equal(compare(ordered[i], ordered[j]), Math.sign(i - j), `compare(${ordered[i]}, ${ordered[j]})`);
    }
  }
  assert.equal(compare("1.0.0+build1", "1.0.0+build2"), 0, "build metadata is ignored");
  assert.equal(compare("1.0.0-rc.1+a", "1.0.0-rc.1+b"), 0);
  assert.equal(compare("1.2.3-x.7.z.92", "1.2.3-x.7.z.92"), 0);
  assert.equal(compare("1.0.0-1", "1.0.0-alpha"), -1, "numeric is lower than alphanumeric");
  assert.equal(compare("1.0.0-a-b", "1.0.0-a.b"), 1, "a hyphen is part of an identifier");

  const shuffled = ["1.10.0", "1.0.0-rc.1", "1.2.0", "1.0.0", "1.9.0", "1.0.0-alpha", "0.9.9"];
  const copy = [...shuffled];
  assert.deepEqual(sortVersions(shuffled), ["0.9.9", "1.0.0-alpha", "1.0.0-rc.1", "1.0.0", "1.2.0", "1.9.0", "1.10.0"]);
  assert.deepEqual(shuffled, copy, "sortVersions must not change its input");

  for (const bad of ["1.2", "01.2.3", "1.02.3", "1.2.03", "v1.2.3", "1.2.3-", "1.2.3-01", "1.2.3+", "", "1.2.3.4", " 1.2.3", 123, null, undefined]) {
    assert.throws(() => compare(bad, "1.0.0"), TypeError, `compare(${JSON.stringify(bad)}, ...)`);
    assert.throws(() => compare("1.0.0", bad), TypeError);
  }
  assert.throws(() => sortVersions(["1.0.0", "nope"]), TypeError);
});
