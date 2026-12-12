import { toNumber } from "./answers.js";

export function valuesClose(left, right) {
  return Math.abs(left - right) <= 1e-6;
}

export function formatNumber(value) {
  if (!Number.isFinite(value)) throw new Error("not a number");
  if (Math.abs(value - Math.round(value)) <= 1e-6) return String(Math.round(value));
  return value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
}

function tokenize(input) {
  const source = String(input)
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .replace(/\s+/g, "");
  const tokens = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch >= "0" && ch <= "9") {
      let j = i + 1;
      while (j < source.length && source[j] >= "0" && source[j] <= "9") j += 1;
      if (source[j] === "." && source[j + 1] >= "0" && source[j + 1] <= "9") {
        j += 2;
        while (j < source.length && source[j] >= "0" && source[j] <= "9") j += 1;
      }
      const value = Number(source.slice(i, j));
      if (!Number.isFinite(value)) throw new Error("bad number");
      tokens.push({ type: "num", value });
      i = j;
      continue;
    }
    if ("+-*/()".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }
    throw new Error("bad expr");
  }
  return tokens;
}

export function safeEval(input) {
  const tokens = tokenize(input);
  let i = 0;
  const peek = () => tokens[i];
  const eat = () => tokens[i++];

  function parseExpr() {
    let left = parseTerm();
    while (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = eat().value;
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parseFactor();
    while (peek() && peek().type === "op" && (peek().value === "*" || peek().value === "/")) {
      const op = eat().value;
      const right = parseFactor();
      if (op === "/" && right === 0) throw new Error("divide by zero");
      left = op === "*" ? left * right : left / right;
    }
    return left;
  }

  function parseFactor() {
    const token = peek();
    if (!token) throw new Error("bad expr");
    if (token.type === "op" && token.value === "-") {
      eat();
      return -parseFactor();
    }
    if (token.type === "op" && token.value === "(") {
      eat();
      const value = parseExpr();
      if (!peek() || peek().value !== ")") throw new Error("bad expr");
      eat();
      return value;
    }
    if (token.type === "num") {
      eat();
      return token.value;
    }
    throw new Error("bad expr");
  }

  const value = parseExpr();
  if (i !== tokens.length) throw new Error("bad expr");
  return value;
}

export function expressionMatchesAnswer(expr, answer) {
  const expected = toNumber(answer);
  if (expected == null) return false;
  return valuesClose(safeEval(expr), expected);
}

export function numbersInExpr(expr) {
  return String(expr).match(/\d+(?:\.\d+)?/g) || [];
}

export function numbersAppearInPrompt(expr, prompt) {
  return numbersInExpr(expr).every((number) => {
    const body = number.replace(".", "\\.");
    return new RegExp(`(?:^|\\D)${body}(?:\\D|$)`).test(String(prompt));
  });
}
