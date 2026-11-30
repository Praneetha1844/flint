import { assert, check, load } from "../_lib.mjs";
await check(async () => {
  const { evaluate } = await load("src/calc.js");
  const cases = [["1+2*3", 7], ["(1+2)*3", 9], ["2^3^2", 512], ["-2^2", -4], ["2*-3", -6], ["10/4", 2.5], [" 7 - 2 - 1 ", 4], ["1.5*4", 6], ["2^-1", 0.5], ["(2+3)^2", 25], ["8/2/2", 2], ["\t3 +\t4", 7], ["-(1+2)", -3], [".5+.5", 1], ["2*(3+(4-1))", 12]];
  for (const [src, want] of cases) assert.equal(evaluate(src), want, `evaluate(${JSON.stringify(src)})`);
  for (const bad of ["", "   ", "2+", "*3", "(1", "1)", "1 $ 2", "2 3", "1/0", "()", "1+*2", "abc"]) assert.throws(() => evaluate(bad), Error, `should reject ${JSON.stringify(bad)}`);
});
