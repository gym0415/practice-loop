const UNIT =
  /(centimeters?|cm|cents?|dollars?|inches?|inch|in|feet|foot|ft|meters?|minutes?|minute|min|hours?|hour|hr|pages?|apples?)$/i;

export function parseFraction(value) {
  const match = String(value ?? "").trim().match(/^(-?\d+)\s*\/\s*(-?\d+)$/);
  if (!match) return null;
  const n = Number(match[1]);
  const d = Number(match[2]);
  if (!Number.isFinite(n) || !Number.isFinite(d) || d === 0) return null;
  return { n, d };
}

export function toNumber(value) {
  if (value == null) return null;
  let text = String(value).trim().toLowerCase();
  if (!text) return null;
  text = text.replace(/[$,]/g, "").replace(/\s+/g, "");
  text = text.replace(UNIT, "");
  if (/^-?\d+\.$/.test(text)) text = text.slice(0, -1);
  if (!/^-?\d+(?:\.\d+)?$/.test(text)) return null;
  return Number(text);
}

export function canonRemainder(value) {
  const match = String(value ?? "").trim().match(/^(\d+)\s*(?:r|remainder)\s*(\d+)$/i);
  if (!match) return null;
  return `${Number(match[1])} R ${Number(match[2])}`;
}

export function canonTime(value) {
  const match = String(value ?? "")
    .trim()
    .toLowerCase()
    .match(/^(\d{1,2})\s*:\s*(\d{2})\s*(a\.?m\.?|p\.?m\.?)?$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 1 || hour > 12 || minute > 59) return null;
  const meridian = match[3] ? (match[3].startsWith("a") ? "am" : "pm") : "";
  return `${hour}:${String(minute).padStart(2, "0")}${meridian ? ` ${meridian}` : ""}`;
}

export function normText(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b(a|an|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function timesMatch(given, answer) {
  const left = canonTime(given);
  const right = canonTime(answer);
  if (!left || !right) return false;
  const [clockLeft, merLeft] = left.split(" ");
  const [clockRight, merRight] = right.split(" ");
  if (clockLeft !== clockRight) return false;
  if (merLeft && merRight && merLeft !== merRight) return false;
  return true;
}

export function answersMatch(problem, given) {
  if (given == null || String(given).trim() === "") return false;
  const mode = problem.mode || "number";
  if (mode === "remainder") {
    const left = canonRemainder(given);
    const right = canonRemainder(problem.answer);
    return Boolean(left && right && left === right);
  }
  if (mode === "time") return timesMatch(given, problem.answer);
  if (mode === "exact-fraction" || mode === "equivalent-fraction") {
    const left = parseFraction(given);
    const right = parseFraction(problem.answer);
    if (!left || !right) return false;
    if (mode === "exact-fraction") return left.n === right.n && left.d === right.d;
    return left.n * right.d === right.n * left.d;
  }
  if (mode === "text") {
    const left = normText(given);
    return left !== "" && left === normText(problem.answer);
  }
  const left = toNumber(given);
  const right = toNumber(problem.answer);
  if (left == null || right == null) return false;
  return Math.abs(left - right) <= 1e-6;
}

export function sampleAnswers(problems, { miss = true } = {}) {
  const answers = {};
  for (const problem of problems) {
    const useMiss = miss && (problem.number - 1) % 3 === 1;
    answers[String(problem.number)] = useMiss ? problem.distractor : problem.answer;
  }
  return answers;
}

function answersFromJson(data) {
  const answers = {};
  const source = Array.isArray(data)
    ? data
    : data && typeof data.answers === "object"
      ? Object.entries(data.answers).map(([number, answer]) => ({ number, answer }))
      : data && typeof data === "object"
        ? Object.entries(data).map(([number, answer]) => ({ number, answer }))
        : [];
  for (const item of source) {
    const number = item.number ?? item.n;
    const value = item.answer ?? item.value ?? item.text;
    if (number == null || value == null || String(value).trim() === "") continue;
    if (!/^\d+$/.test(String(number).trim())) continue;
    answers[String(Number(number))] = String(value).trim();
  }
  return answers;
}

export function parseAnswerText(text, filename = "") {
  const raw = String(text ?? "").replace(/^\uFEFF/, "").trim();
  if (!raw) return {};
  const name = String(filename).toLowerCase();
  if (name.endsWith(".json") || raw.startsWith("{") || raw.startsWith("[")) {
    return answersFromJson(JSON.parse(raw));
  }
  const answers = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let match = trimmed.match(/^(?:problem\s*)?(\d+)\s*[.):]\s*(.+)$/i);
    if (!match) match = trimmed.match(/^(\d+)\s*,\s*(.+)$/);
    if (!match) continue;
    const value = match[2].trim();
    if (!value) continue;
    answers[String(Number(match[1]))] = value;
  }
  return answers;
}

export function lookupAnswer(answers, number) {
  if (!answers) return "";
  const value = answers[number] ?? answers[String(number)];
  return value == null ? "" : String(value);
}
