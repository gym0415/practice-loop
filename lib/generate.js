import { answersMatch } from "./answers.js";
import { getGrade, skillById, skillsForTopics } from "./catalog.js";
import { expressionMatchesAnswer, formatNumber, numbersAppearInPrompt, safeEval } from "./check.js";
import { planSheet } from "./plan.js";
import { pick, randInt, rngFromSeed } from "./rng.js";

function endTime(hour, minute, add) {
  const total = (hour % 12) * 60 + minute + add;
  const wrapped = ((Math.floor(total / 60) % 12) + 12) % 12;
  const displayHour = wrapped === 0 ? 12 : wrapped;
  const displayMinute = ((minute + add) % 60 + 60) % 60;
  return `${displayHour}:${String(displayMinute).padStart(2, "0")}`;
}

function assertProblem(problem) {
  const label = problem.skillId || "problem";
  if (!problem.prompt || !String(problem.prompt).trim()) throw new Error(`${label} missing prompt`);
  if (problem.answer == null || String(problem.answer).trim() === "") throw new Error(`${label} missing answer`);
  if (!answersMatch(problem, problem.answer)) throw new Error(`${label} answer does not match`);
  if (problem.distractor == null || answersMatch(problem, problem.distractor)) {
    throw new Error(`${label} distractor matches`);
  }
  const check = problem.check || {};
  if (check.expr) {
    if (!expressionMatchesAnswer(check.expr, problem.answer)) throw new Error(`${label} expr mismatch`);
    if (!check.allowHidden && !numbersAppearInPrompt(check.expr, problem.prompt)) {
      throw new Error(`${label} numbers missing`);
    }
  }
  if (check.kind === "remainder") {
    const { dividend, divisor, q, r } = check;
    if (q * divisor + r !== dividend || r <= 0 || r >= divisor) throw new Error(`${label} remainder math`);
    if (!problem.prompt.includes(String(dividend)) || !problem.prompt.includes(String(divisor))) {
      throw new Error(`${label} remainder numbers missing`);
    }
  }
  if (check.kind === "count") {
    const dots = (problem.prompt.match(/●/g) || []).length;
    if (String(dots) !== String(problem.answer)) throw new Error(`${label} dot count`);
  }
  if (check.kind === "time") {
    const [hour, minute] = check.start;
    const expected = endTime(hour, minute, check.add);
    if (!String(problem.answer).startsWith(expected)) throw new Error(`${label} time`);
  }
  if (check.kind === "skip") {
    for (let i = 1; i < check.values.length; i += 1) {
      if (check.values[i] - check.values[i - 1] !== check.step) throw new Error(`${label} skip`);
    }
    if (String(check.values.at(-1)) !== String(problem.answer)) throw new Error(`${label} skip answer`);
  }
  if (check.kind === "compare") {
    if (!problem.prompt.includes(String(check.right)) || !problem.prompt.includes(String(check.wrong))) {
      throw new Error(`${label} compare choices missing`);
    }
    if (String(problem.answer) !== String(check.right)) throw new Error(`${label} compare answer`);
  }
  if (check.kind === "place-value") {
    if (!problem.prompt.includes(check.numeral)) throw new Error(`${label} numeral missing`);
    if (Number(problem.answer) !== Number(check.value)) throw new Error(`${label} place value`);
  }
  if (check.kind === "fraction") {
    const [n, d] = check.expect;
    if (problem.answer !== `${n}/${d}`) throw new Error(`${label} fraction`);
  }
  if (check.kind === "text" && !check.allowed.includes(String(problem.answer).toLowerCase())) {
    throw new Error(`${label} text`);
  }
  return problem;
}

function make(skill, fields) {
  return assertProblem({
    skillId: skill.id,
    skillName: skill.name,
    topicId: skill.topicId,
    prompt: fields.prompt,
    answer: String(fields.answer),
    distractor: String(fields.distractor),
    mode: fields.mode || "number",
    check: fields.check || {},
  });
}

function exprProblem(skill, fields) {
  const value = safeEval(fields.expr);
  const answer = fields.answer == null ? formatNumber(value) : String(fields.answer);
  let distractor = fields.distractor == null ? formatNumber(value + 1) : String(fields.distractor);
  const draft = { answer, mode: fields.mode || "number" };
  if (answersMatch(draft, distractor)) distractor = formatNumber(value + 3);
  return make(skill, {
    prompt: fields.prompt,
    answer,
    distractor,
    mode: draft.mode,
    check: { expr: fields.expr, allowHidden: Boolean(fields.allowHidden) },
  });
}

function addGen(skill, rng, { lo, hi, sumMax, regroup }) {
  for (let i = 0; i < 200; i += 1) {
    const a = randInt(rng, lo, hi);
    const b = randInt(rng, lo, hi);
    const sum = a + b;
    if (sum === 0 || (sumMax != null && sum > sumMax)) continue;
    const does = (a % 10) + (b % 10) >= 10;
    if (regroup === true && !does) continue;
    if (regroup === false && does) continue;
    const wrong = does ? sum - 10 : sum + 1;
    if (wrong === sum || wrong < 0) continue;
    return exprProblem(skill, {
      prompt: `${a} + ${b} =`,
      expr: `${a}+${b}`,
      answer: String(sum),
      distractor: String(wrong),
    });
  }
  throw new Error(`no add for ${skill.id}`);
}

function subGen(skill, rng, { max, regroup }) {
  for (let i = 0; i < 200; i += 1) {
    const a = randInt(rng, 2, max);
    const b = randInt(rng, 1, a - 1);
    const does = (a % 10) < (b % 10);
    if (regroup === true && !does) continue;
    if (regroup === false && does) continue;
    const diff = a - b;
    const wrong = does ? diff + 10 : diff + 1;
    return exprProblem(skill, {
      prompt: `${a} - ${b} =`,
      expr: `${a}-${b}`,
      answer: String(diff),
      distractor: String(wrong),
    });
  }
  throw new Error(`no sub for ${skill.id}`);
}

function wordGen(skill, rng, { min, max }) {
  if (rng() < 0.5) {
    const a = randInt(rng, min, Math.max(min, max - min));
    const b = randInt(rng, Math.min(min, max - a), max - a);
    const sum = a + b;
    const does = (a % 10) + (b % 10) >= 10;
    const wrong = does ? Math.max(0, sum - 10) : sum + 1;
    const prompt = rng() < 0.5
      ? `A store has ${a} apples. It gets ${b} more. How many apples are there?`
      : `The class reads ${a} pages on Monday and ${b} pages on Tuesday. How many pages is that?`;
    return exprProblem(skill, {
      prompt,
      expr: `${a}+${b}`,
      answer: String(sum),
      distractor: String(wrong === sum ? sum + 2 : wrong),
    });
  }
  const a = randInt(rng, Math.max(min, 2), max);
  const b = randInt(rng, 1, Math.min(a - 1, Math.max(1, a - 1)));
  const diff = a - b;
  return exprProblem(skill, {
    prompt: `A store has ${a} apples. It sells ${b}. How many apples are left?`,
    expr: `${a}-${b}`,
    answer: String(diff),
    distractor: String(diff + 1),
  });
}

function mulGen(skill, rng, ranges) {
  const a = randInt(rng, ranges.alo, ranges.ahi);
  const b = randInt(rng, ranges.blo, ranges.bhi);
  const product = a * b;
  const wrong = a * (b + 1);
  return exprProblem(skill, {
    prompt: `${a} × ${b} =`,
    expr: `${a}*${b}`,
    answer: String(product),
    distractor: String(wrong === product ? product + 1 : wrong),
  });
}

function divGen(skill, rng, ranges) {
  const divisor = randInt(rng, ranges.dlo, ranges.dhi);
  const quotient = randInt(rng, ranges.qlo, ranges.qhi);
  const dividend = divisor * quotient;
  return exprProblem(skill, {
    prompt: `${dividend} ÷ ${divisor} =`,
    expr: `${dividend}/${divisor}`,
    answer: String(quotient),
    distractor: String(quotient + 1),
  });
}

function remGen(skill, rng, ranges) {
  const divisor = randInt(rng, ranges.dlo, ranges.dhi);
  const q = randInt(rng, ranges.qlo, ranges.qhi);
  const r = randInt(rng, 1, divisor - 1);
  const dividend = q * divisor + r;
  const distractor = r + 1 < divisor ? `${q} R ${r + 1}` : `${q + 1} R ${r}`;
  return make(skill, {
    prompt: `${dividend} ÷ ${divisor} =`,
    answer: `${q} R ${r}`,
    distractor,
    mode: "remainder",
    check: { kind: "remainder", dividend, divisor, q, r },
  });
}

function moreLess(skill, rng) {
  const n = randInt(rng, 1, 9);
  if (rng() < 0.5) {
    return exprProblem(skill, {
      prompt: `What number is 1 more than ${n}?`,
      expr: `${n}+1`,
      answer: String(n + 1),
      distractor: String(n - 1 < 0 ? n + 2 : n - 1),
    });
  }
  return exprProblem(skill, {
    prompt: `What number is 1 less than ${n}?`,
    expr: `${n}-1`,
    answer: String(n - 1),
    distractor: String(n + 1),
  });
}

function compareNum(skill, rng, { lo, hi }) {
  let a = randInt(rng, lo, hi);
  let b = randInt(rng, lo, hi);
  if (a === b) b = a === hi ? a - 1 : a + 1;
  const right = Math.max(a, b);
  const wrong = Math.min(a, b);
  return make(skill, {
    prompt: `Which is greater, ${a} or ${b}?`,
    answer: String(right),
    distractor: String(wrong),
    mode: "number",
    check: { kind: "compare", right, wrong },
  });
}

function compareLength(skill, rng) {
  let a = randInt(rng, 2, 30);
  let b = randInt(rng, 2, 30);
  if (a === b) b += 1;
  const right = Math.max(a, b);
  const wrong = Math.min(a, b);
  return make(skill, {
    prompt: `Which is longer, ${a} centimeters or ${b} centimeters?`,
    answer: String(right),
    distractor: String(wrong),
    mode: "number",
    check: { kind: "compare", right, wrong },
  });
}

const SHAPES = [
  ["circle", "It is perfectly round."],
  ["triangle", "It has 3 straight sides."],
  ["square", "It has 4 equal straight sides."],
  ["rectangle", "It has 4 sides and square corners."],
];

function shapeGen(skill, rng) {
  const [name, clue] = pick(rng, SHAPES);
  const other = pick(rng, SHAPES.filter(([candidate]) => candidate !== name))[0];
  return make(skill, {
    prompt: `${clue} What is the shape?`,
    answer: name,
    distractor: other,
    mode: "text",
    check: { kind: "text", allowed: SHAPES.map(([candidate]) => candidate) },
  });
}

function countGen(skill, rng) {
  const n = randInt(rng, 1, 10);
  const dots = Array.from({ length: n }, () => "●").join(" ");
  return make(skill, {
    prompt: `How many dots?\n${dots}`,
    answer: String(n),
    distractor: String(n === 10 ? 9 : n + 1),
    mode: "number",
    check: { kind: "count" },
  });
}

function placeCompose(skill, rng, { hundreds }) {
  const h = hundreds ? randInt(rng, 1, 9) : 0;
  const t = randInt(rng, hundreds ? 0 : 1, 9);
  const o = randInt(rng, 0, 9);
  const value = h * 100 + t * 10 + o;
  const expr = h ? `${h}*100+${t}*10+${o}` : `${t}*10+${o}`;
  const prompt = h
    ? `What number is ${h} hundreds, ${t} tens, and ${o} ones?`
    : `What number is ${t} tens and ${o} ones?`;
  const swapped = h ? Number(`${o}${t}${h}`) : o * 10 + t;
  const wrong = swapped === value ? value + 1 : swapped;
  return exprProblem(skill, {
    prompt,
    expr,
    answer: String(value),
    distractor: String(wrong),
    allowHidden: true,
  });
}

function placeDigit(skill, rng, { minDigits, maxDigits }) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const digits = randInt(rng, minDigits, maxDigits);
    const places = [];
    for (let power = digits - 1; power >= 0; power -= 1) {
      places.push({
        digit: randInt(rng, power === digits - 1 ? 1 : 0, 9),
        power,
      });
    }
    const unique = places.filter(
      (place) => place.digit !== 0 && places.filter((other) => other.digit === place.digit).length === 1,
    );
    if (!unique.length) continue;
    const choice = pick(rng, unique);
    const numeral = Number(places.map((place) => place.digit).join("")).toLocaleString("en-US");
    const value = choice.digit * 10 ** choice.power;
    const other = places.find((place) => place !== choice);
    const wrong = other ? choice.digit * 10 ** other.power : value + 10;
    if (wrong === value) continue;
    return make(skill, {
      prompt: `What is the value of the ${choice.digit} in ${numeral}?`,
      answer: String(value),
      distractor: String(wrong),
      mode: "number",
      check: { kind: "place-value", numeral, value },
    });
  }
  throw new Error(`no place value for ${skill.id}`);
}

function decimalPlace(skill, rng) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const ones = randInt(rng, 1, 9);
    const tenths = randInt(rng, 1, 9);
    const hundredths = randInt(rng, 1, 9);
    if (new Set([ones, tenths, hundredths]).size < 3) continue;
    const useTenths = rng() < 0.5;
    const digit = useTenths ? tenths : hundredths;
    const value = useTenths ? tenths / 10 : hundredths / 100;
    const answer = useTenths ? value.toFixed(1) : value.toFixed(2);
    const distractor = useTenths ? (tenths / 100).toFixed(2) : (hundredths / 10).toFixed(1);
    const numeral = `${ones}.${tenths}${hundredths}`;
    return make(skill, {
      prompt: `What is the value of the ${digit} in ${numeral}?`,
      answer,
      distractor,
      mode: "number",
      check: { kind: "place-value", numeral, value: Number(answer) },
    });
  }
  throw new Error("no decimal place");
}

function skipGen(skill, rng) {
  const step = pick(rng, [2, 5, 10]);
  const start = step * randInt(rng, 1, 8);
  const values = [start, start + step, start + 2 * step, start + 3 * step];
  return make(skill, {
    prompt: `Count by ${step}s: ${values.slice(0, 3).join(", ")}, ___`,
    answer: String(values[3]),
    distractor: String(values[3] + step),
    mode: "number",
    check: { kind: "skip", step, values },
  });
}

function timeDistractor(hour, minute, add, answer) {
  const answerHour = Number(answer.split(":")[0]);
  if (answerHour === hour) {
    const extra = endTime(hour, minute, add + 5);
    if (extra !== answer) return extra;
  }
  const start = `${hour}:${String(minute).padStart(2, "0")}`;
  return start === answer ? endTime(hour, minute, add + 60) : start;
}

function timeGen(skill, rng) {
  const hour = randInt(rng, 1, 12);
  const minute = pick(rng, [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
  const add = pick(rng, [5, 10, 15, 20, 25, 30, 35, 40]);
  const answer = endTime(hour, minute, add);
  return make(skill, {
    prompt: `A game starts at ${hour}:${String(minute).padStart(2, "0")}. It lasts ${add} minutes. What time does it end?`,
    answer,
    distractor: timeDistractor(hour, minute, add, answer),
    mode: "time",
    check: { kind: "time", start: [hour, minute], add },
  });
}

function centsGen(skill, rng) {
  const dimes = randInt(rng, 1, 9);
  const pennies = randInt(rng, 1, 9);
  const value = dimes * 10 + pennies;
  return exprProblem(skill, {
    prompt: `How many cents are ${dimes} dimes and ${pennies} pennies?`,
    expr: `${dimes}*10+${pennies}`,
    answer: String(value),
    distractor: String(value + 1),
    allowHidden: true,
  });
}

function perimeterGen(skill, rng) {
  const length = randInt(rng, 3, 20);
  const width = randInt(rng, 2, 12);
  return exprProblem(skill, {
    prompt: `A rectangle is ${length} centimeters long and ${width} centimeters wide. What is the perimeter in centimeters?`,
    expr: `${length}+${width}+${length}+${width}`,
    answer: String(length * 2 + width * 2),
    distractor: String(length + width),
  });
}

const CONVERSIONS = [
  { name: "feet", singular: "foot", each: "inches", factor: 12 },
  { name: "hours", singular: "hour", each: "minutes", factor: 60 },
  { name: "meters", singular: "meter", each: "centimeters", factor: 100 },
];

function convertGen(skill, rng) {
  const item = pick(rng, CONVERSIONS);
  const n = randInt(rng, 2, 8);
  return exprProblem(skill, {
    prompt: `How many ${item.each} are in ${n} ${n === 1 ? item.singular : item.name}?`,
    expr: `${n}*${item.factor}`,
    answer: String(n * item.factor),
    distractor: String(n * item.factor + n),
    allowHidden: true,
  });
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x || 1;
}

function reduce(n, d) {
  const g = gcd(n, d);
  return [n / g, d / g];
}

function equivGen(skill, rng) {
  const [n, d] = pick(rng, [[1, 2], [1, 3], [1, 4], [2, 3], [3, 4]]);
  const k = pick(rng, [2, 3, 4]);
  return make(skill, {
    prompt: `Write a fraction equal to ${n * k}/${d * k}.`,
    answer: `${n}/${d}`,
    distractor: `${n}/${d + 1}`,
    mode: "equivalent-fraction",
    check: { kind: "fraction", expect: [n, d] },
  });
}

function fracAddLike(skill, rng) {
  const d = pick(rng, [2, 3, 4, 5, 6, 8]);
  const a = randInt(rng, 1, d - 1);
  const b = randInt(rng, 1, d - a);
  const [n, den] = reduce(a + b, d);
  const answer = `${n}/${den}`;
  const unsimplified = `${a + b}/${d}`;
  const distractor = unsimplified !== answer ? unsimplified : `${n + 1}/${den}`;
  return make(skill, {
    prompt: `${a}/${d} + ${b}/${d} =`,
    answer,
    distractor,
    mode: "exact-fraction",
    check: { kind: "fraction", expect: [n, den] },
  });
}

function fracAddUnlike(skill, rng) {
  const item = pick(rng, [
    { prompt: "1/2 + 1/4 =", expect: [3, 4], distractor: "2/6" },
    { prompt: "1/3 + 1/6 =", expect: [1, 2], distractor: "2/9" },
    { prompt: "1/2 + 1/3 =", expect: [5, 6], distractor: "2/5" },
    { prompt: "2/3 + 1/6 =", expect: [5, 6], distractor: "3/9" },
    { prompt: "3/4 - 1/4 =", expect: [1, 2], distractor: "2/4" },
    { prompt: "5/6 - 1/3 =", expect: [1, 2], distractor: "4/3" },
    { prompt: "1/2 - 1/4 =", expect: [1, 4], distractor: "0/2" },
  ]);
  return make(skill, {
    prompt: item.prompt,
    answer: `${item.expect[0]}/${item.expect[1]}`,
    distractor: item.distractor,
    mode: "exact-fraction",
    check: { kind: "fraction", expect: item.expect },
  });
}

function fracMul(skill, rng) {
  const a = randInt(rng, 1, 4);
  const b = randInt(rng, 2, 6);
  const c = randInt(rng, 1, 4);
  const d = randInt(rng, 2, 6);
  const [n, den] = reduce(a * c, b * d);
  const answer = `${n}/${den}`;
  const unsimplified = `${a * c}/${b * d}`;
  const distractor = unsimplified !== answer ? unsimplified : `${a + c}/${b + d}`;
  return make(skill, {
    prompt: `${a}/${b} × ${c}/${d} =`,
    answer,
    distractor,
    mode: "exact-fraction",
    check: { kind: "fraction", expect: [n, den] },
  });
}

function unitFrac(skill, rng) {
  const d = randInt(rng, 2, 8);
  return make(skill, {
    prompt: `1 of ${d} equal parts is shaded. What fraction is shaded?`,
    answer: `1/${d}`,
    distractor: `${d}/1`,
    mode: "exact-fraction",
    check: { kind: "fraction", expect: [1, d] },
  });
}

function decAdd(skill, rng) {
  if (rng() < 0.35) {
    const a = randInt(rng, 2, 9);
    const b = randInt(rng, 1, a);
    return exprProblem(skill, {
      prompt: `${(a / 10).toFixed(1)} - ${(b / 10).toFixed(1)} =`,
      expr: `${(a / 10).toFixed(1)}-${(b / 10).toFixed(1)}`,
      answer: ((a - b) / 10).toFixed(1),
      distractor: ((a - b + 1) / 10).toFixed(1),
    });
  }
  if (rng() < 0.65) {
    const a = randInt(rng, 1, 9);
    const b = randInt(rng, 1, 9);
    return exprProblem(skill, {
      prompt: `${(a / 10).toFixed(1)} + ${(b / 10).toFixed(1)} =`,
      expr: `${(a / 10).toFixed(1)}+${(b / 10).toFixed(1)}`,
      answer: ((a + b) / 10).toFixed(1),
      distractor: ((a + b + 1) / 10).toFixed(1),
    });
  }
  const a = randInt(rng, 1, 80);
  const b = randInt(rng, 1, 19);
  return exprProblem(skill, {
    prompt: `${(a / 100).toFixed(2)} + ${(b / 100).toFixed(2)} =`,
    expr: `${(a / 100).toFixed(2)}+${(b / 100).toFixed(2)}`,
    answer: ((a + b) / 100).toFixed(2),
    distractor: ((a + b + 1) / 100).toFixed(2),
  });
}

function decMul(skill, rng) {
  if (rng() < 0.5) {
    const a = randInt(rng, 1, 9);
    const b = randInt(rng, 2, 9);
    return exprProblem(skill, {
      prompt: `${(a / 10).toFixed(1)} × ${b} =`,
      expr: `${(a / 10).toFixed(1)}*${b}`,
      answer: ((a * b) / 10).toFixed(1),
      distractor: ((a * (b + 1)) / 10).toFixed(1),
    });
  }
  const quotient = randInt(rng, 2, 9);
  const divisor = randInt(rng, 2, 9);
  const dividend = quotient * divisor;
  return exprProblem(skill, {
    prompt: `${(dividend / 10).toFixed(1)} ÷ ${divisor} =`,
    expr: `${(dividend / 10).toFixed(1)}/${divisor}`,
    answer: (quotient / 10).toFixed(1),
    distractor: ((quotient + 1) / 10).toFixed(1),
  });
}

function orderGen(skill, rng) {
  if (rng() < 0.5) {
    const a = randInt(rng, 2, 9);
    const b = randInt(rng, 2, 9);
    const c = randInt(rng, 2, 6);
    const answer = a + b * c;
    const wrong = (a + b) * c;
    if (answer === wrong) return orderGen(skill, rng);
    return exprProblem(skill, {
      prompt: `${a} + ${b} × ${c} =`,
      expr: `${a}+${b}*${c}`,
      answer: String(answer),
      distractor: String(wrong),
    });
  }
  const a = randInt(rng, 2, 8);
  const b = randInt(rng, 2, 6);
  const c = randInt(rng, 2, 5);
  const answer = (a + b) * c;
  const wrong = a + b * c;
  if (answer === wrong) return orderGen(skill, rng);
  return exprProblem(skill, {
    prompt: `(${a} + ${b}) × ${c} =`,
    expr: `(${a}+${b})*${c}`,
    answer: String(answer),
    distractor: String(wrong),
  });
}

function mulWord(skill, rng) {
  const groups = randInt(rng, 2, 9);
  const each = randInt(rng, 2, 9);
  return exprProblem(skill, {
    prompt: `There are ${groups} bags with ${each} apples in each bag. How many apples is that?`,
    expr: `${groups}*${each}`,
    answer: String(groups * each),
    distractor: String(groups + each),
  });
}

function divWord(skill, rng) {
  const bags = randInt(rng, 2, 9);
  const each = randInt(rng, 2, 9);
  return exprProblem(skill, {
    prompt: `${bags * each} apples are shared equally into ${bags} bags. How many apples are in each bag?`,
    expr: `${bags * each}/${bags}`,
    answer: String(each),
    distractor: String(each + 1),
  });
}

function multiWord(skill, rng) {
  const boxes = randInt(rng, 2, 9);
  const each = randInt(rng, 2, 9);
  const sold = randInt(rng, 1, boxes * each - 1);
  return exprProblem(skill, {
    prompt: `A store has ${boxes} boxes with ${each} apples in each box. It sells ${sold}. How many apples are left?`,
    expr: `${boxes}*${each}-${sold}`,
    answer: String(boxes * each - sold),
    distractor: String(boxes * each),
  });
}

function measureChoice(rng, skill, choices) {
  return pick(rng, choices)(skill, rng);
}

export const GENERATORS = {
  "k-count": countGen,
  "k-more-less": moreLess,
  "k-compare": (skill, rng) => compareNum(skill, rng, { lo: 0, hi: 10 }),
  "k-shapes": shapeGen,
  "k-add": (skill, rng) => addGen(skill, rng, { lo: 1, hi: 4, sumMax: 5, regroup: null }),
  "k-sub": (skill, rng) => subGen(skill, rng, { max: 5, regroup: false }),
  "g1-add-10": (skill, rng) => addGen(skill, rng, { lo: 0, hi: 10, sumMax: 10, regroup: null }),
  "g1-add-20": (skill, rng) => addGen(skill, rng, { lo: 1, hi: 15, sumMax: 20, regroup: null }),
  "g1-sub-10": (skill, rng) => subGen(skill, rng, { max: 10, regroup: false }),
  "g1-sub-20": (skill, rng) => subGen(skill, rng, { max: 20, regroup: null }),
  "g1-place": (skill, rng) => placeCompose(skill, rng, { hundreds: false }),
  "g1-compare": (skill, rng) => compareNum(skill, rng, { lo: 10, hi: 100 }),
  "g1-word": (skill, rng) => wordGen(skill, rng, { min: 1, max: 20 }),
  "g1-length": compareLength,
  "g2-add-100": (skill, rng) => addGen(skill, rng, { lo: 10, hi: 80, sumMax: 100, regroup: false }),
  "g2-add-regroup": (skill, rng) => addGen(skill, rng, { lo: 10, hi: 80, sumMax: 100, regroup: true }),
  "g2-sub-100": (skill, rng) => subGen(skill, rng, { max: 99, regroup: false }),
  "g2-sub-regroup": (skill, rng) => subGen(skill, rng, { max: 99, regroup: true }),
  "g2-place": (skill, rng) => placeCompose(skill, rng, { hundreds: true }),
  "g2-skip": skipGen,
  "g2-word-100": (skill, rng) => wordGen(skill, rng, { min: 10, max: 99 }),
  "g2-measure": (skill, rng) => measureChoice(rng, skill, [compareLength, timeGen, centsGen]),
  "g3-mult-facts": (skill, rng) => mulGen(skill, rng, { alo: 0, ahi: 10, blo: 0, bhi: 10 }),
  "g3-mult": (skill, rng) => mulGen(skill, rng, { alo: 11, ahi: 20, blo: 2, bhi: 5 }),
  "g3-div": (skill, rng) => divGen(skill, rng, { dlo: 1, dhi: 10, qlo: 1, qhi: 10 }),
  "g3-div-rem": (skill, rng) => remGen(skill, rng, { dlo: 2, dhi: 9, qlo: 1, qhi: 9 }),
  "g3-place": (skill, rng) => placeDigit(skill, rng, { minDigits: 4, maxDigits: 4 }),
  "g3-frac": unitFrac,
  "g3-measure": (skill, rng) => measureChoice(rng, skill, [timeGen, perimeterGen]),
  "g3-word": (skill, rng) => measureChoice(rng, skill, [mulWord, divWord]),
  "g4-mult": (skill, rng) => mulGen(skill, rng, { alo: 12, ahi: 30, blo: 11, bhi: 19 }),
  "g4-div": (skill, rng) => divGen(skill, rng, { dlo: 2, dhi: 9, qlo: 11, qhi: 40 }),
  "g4-frac-eq": equivGen,
  "g4-frac-add": fracAddLike,
  "g4-dec": decAdd,
  "g4-place": (skill, rng) => placeDigit(skill, rng, { minDigits: 5, maxDigits: 6 }),
  "g4-word": multiWord,
  "g4-measure": (skill, rng) => measureChoice(rng, skill, [perimeterGen, convertGen]),
  "g5-mult": (skill, rng) => mulGen(skill, rng, { alo: 100, ahi: 240, blo: 2, bhi: 8 }),
  "g5-div": (skill, rng) => remGen(skill, rng, { dlo: 3, dhi: 12, qlo: 10, qhi: 30 }),
  "g5-frac": fracAddUnlike,
  "g5-frac-mul": fracMul,
  "g5-dec": decMul,
  "g5-place": decimalPlace,
  "g5-measure": convertGen,
  "g5-word": multiWord,
  "g5-order": orderGen,
};

export function generateOne(skill, rng, recent = []) {
  const generator = GENERATORS[skill.id];
  if (!generator) throw new Error(`no generator for ${skill.id}`);
  const seen = new Set(recent);
  let last;
  for (let i = 0; i < 16; i += 1) {
    last = generator(skill, rng);
    if (!seen.has(last.prompt)) return last;
  }
  return last;
}

export function toPublic(problem, number = problem.number) {
  return {
    number,
    prompt: problem.prompt,
    answer: problem.answer,
    distractor: problem.distractor,
    mode: problem.mode,
    skillId: problem.skillId,
    skillName: problem.skillName,
    topicId: problem.topicId,
  };
}

function sampleExpr(skill, fields) {
  return toPublic(exprProblem(skill, fields));
}

export function readmeSampleProblems() {
  const regroup = skillById("g2-add-regroup");
  const plain = skillById("g2-add-100");
  const word = skillById("g2-word-100");
  const problems = [
    sampleExpr(regroup, { prompt: "15 + 6 =", expr: "15+6", answer: "21", distractor: "11" }),
    sampleExpr(regroup, { prompt: "64 + 16 =", expr: "64+16", answer: "80", distractor: "70" }),
    sampleExpr(regroup, { prompt: "87 + 4 =", expr: "87+4", answer: "91", distractor: "81" }),
    sampleExpr(plain, { prompt: "30 + 46 =", expr: "30+46", answer: "76", distractor: "77" }),
    sampleExpr(plain, { prompt: "84 + 2 =", expr: "84+2", answer: "86", distractor: "87" }),
    sampleExpr(plain, { prompt: "21 + 17 =", expr: "21+17", answer: "38", distractor: "39" }),
    sampleExpr(word, {
      prompt: "A store has 97 apples. It sells 14. How many apples are left?",
      expr: "97-14",
      answer: "83",
      distractor: "73",
    }),
    sampleExpr(word, {
      prompt: "The class reads 48 pages on Monday and 46 pages on Tuesday. How many pages is that?",
      expr: "48+46",
      answer: "94",
      distractor: "84",
    }),
  ];
  return problems.map((problem, index) => ({ ...problem, number: index + 1 }));
}

function isReadmeSample(options) {
  if (options.seed !== "readme-sample") return false;
  if (String(options.gradeId) !== "2") return false;
  const topics = [...new Set(options.topicIds || [])].map(String).sort();
  if (topics.join(",") !== "addition,word-problems") return false;
  if (options.fresh) return true;
  return !(options.retrySkillIds || []).length;
}

export function describeMix(plan, nameOf) {
  if (plan.freshOnly || !plan.retryList.length) {
    const count = plan.total;
    return `${count} new problem${count === 1 ? "" : "s"} on the topics you picked.`;
  }
  const bits = [...plan.retryList]
    .sort((a, b) => nameOf(a.id).localeCompare(nameOf(b.id)))
    .map(({ id, count }) => `${count} on ${nameOf(id)}`);
  const noun = plan.freshCount === 1 ? "problem" : "problems";
  return `${bits.join(", ")}. Plus ${plan.freshCount} new ${noun} on the topics you picked.`;
}

export function generateAssignment(options) {
  const grade = getGrade(options.gradeId);
  if (!grade) {
    const error = new Error("bad-grade");
    error.status = 400;
    throw error;
  }
  const topicIds = [...new Set((options.topicIds || []).map(String))];
  const skills = skillsForTopics(grade.id, topicIds);
  if (!skills.length) {
    const error = new Error("no-topics");
    error.status = 400;
    throw error;
  }
  const topicLabels = grade.topics.filter((topic) => topicIds.includes(topic.id)).map((topic) => topic.label);
  if (isReadmeSample(options)) {
    return {
      gradeId: grade.id,
      gradeLabel: grade.label,
      topicIds: ["addition", "word-problems"],
      topicLabels: ["Addition", "Word problems"],
      problems: readmeSampleProblems(),
      mix: "8 new problems on the topics you picked.",
      source: "local",
      notice: null,
      seed: "readme-sample",
    };
  }
  const rng = rngFromSeed(options.seed);
  const retryIds = options.fresh ? [] : options.retrySkillIds || [];
  const plan = planSheet(grade.sheetSize, skills.map((skill) => skill.id), retryIds, rng);
  const byId = new Map(skills.map((skill) => [skill.id, skill]));
  const recent = [...(options.recentPrompts || [])];
  const problems = plan.slots.map((slot, index) => {
    const skill = byId.get(slot.skillId) || skillById(slot.skillId);
    const problem = generateOne(skill, rng, recent);
    recent.push(problem.prompt);
    return toPublic(problem, index + 1);
  });
  return {
    gradeId: grade.id,
    gradeLabel: grade.label,
    topicIds,
    topicLabels,
    problems,
    mix: describeMix(plan, (id) => (skillById(id) || byId.get(id)).name),
    source: "local",
    notice: null,
    seed: options.seed ?? null,
  };
}
