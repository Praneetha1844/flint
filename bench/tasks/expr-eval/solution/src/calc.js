export function evaluate(expr) {
  const s = String(expr);
  let i = 0;
  const ws = () => {
    while (s[i] === " " || s[i] === "\t") i++;
  };
  const fail = (m) => {
    throw new SyntaxError(`${m} at position ${i}`);
  };

  function parseExpr() {
    let v = parseTerm();
    for (;;) {
      ws();
      if (s[i] === "+") {
        i++;
        v += parseTerm();
      } else if (s[i] === "-") {
        i++;
        v -= parseTerm();
      } else return v;
    }
  }
  function parseTerm() {
    let v = parseUnary();
    for (;;) {
      ws();
      if (s[i] === "*") {
        i++;
        v *= parseUnary();
      } else if (s[i] === "/") {
        i++;
        const d = parseUnary();
        if (d === 0) throw new RangeError("division by zero");
        v /= d;
      } else return v;
    }
  }
  function parseUnary() {
    ws();
    if (s[i] === "-") {
      i++;
      return -parseUnary();
    }
    return parsePower();
  }
  function parsePower() {
    const base = parseAtom();
    ws();
    if (s[i] === "^") {
      i++;
      return base ** parseUnary();
    }
    return base;
  }
  function parseAtom() {
    ws();
    if (s[i] === "(") {
      i++;
      const v = parseExpr();
      ws();
      if (s[i] !== ")") fail("expected )");
      i++;
      return v;
    }
    const num = /\d+\.?\d*|\.\d+/y;
    num.lastIndex = i;
    const m = num.exec(s);
    if (!m) fail("expected a number");
    i += m[0].length;
    return Number(m[0]);
  }

  const v = parseExpr();
  ws();
  if (i < s.length) fail("unexpected input");
  return v;
}
