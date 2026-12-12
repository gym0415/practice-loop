import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { after } from "node:test";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { answersMatch, parseAnswerText, sampleAnswers } from "../lib/answers.js";
import { numbersAppearInPrompt, safeEval } from "../lib/check.js";
import { getGrade, listSkills, publicCatalog, skillsForTopics } from "../lib/catalog.js";
import { GENERATORS, generateAssignment, generateOne } from "../lib/generate.js";
import {
  applyGrokProblems,
  grokChat,
  summaryIsSafe,
  verifyGrokProblem,
} from "../lib/grok.js";
import { recordAttempts, retrySkills } from "../lib/mastery.js";
import { gradeWork } from "../lib/session.js";
import { rngFromSeed } from "../lib/rng.js";
import { startServer } from "../server.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const previousKey = process.env.XAI_API_KEY;
delete process.env.XAI_API_KEY;

after(() => {
  if (previousKey === undefined) delete process.env.XAI_API_KEY;
  else process.env.XAI_API_KEY = previousKey;
});

const SAMPLE = "Missed 3 of 8. Problem 2 — Addition within 100 with regrouping. Problem 5 — Addition within 100. Problem 8 — Word problems within 100.";

function request(base, method, pathname, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(pathname, base);
    const payload = body == null ? null : Buffer.from(JSON.stringify(body));
    const req = http.request(url, {
      method,
      headers: payload
        ? { "Content-Type": "application/json", "Content-Length": payload.length }
        : {},
    }, (res) => {
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let parsed = text;
        try { parsed = text ? JSON.parse(text) : {}; } catch { parsed = text; }
        resolve({ status: res.statusCode, body: parsed, text });
      });
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test("every catalog skill has a generator", () => {
  const skills = listSkills();
  assert.equal(skills.length, 47);
  const topics = new Set();
  for (const skill of skills) {
    assert.equal(typeof GENERATORS[skill.id], "function");
    const grade = getGrade(skill.gradeId);
    assert.ok(grade.topics.some((topic) => topic.id === skill.topicId));
    topics.add(`${skill.gradeId}:${skill.topicId}`);
  }
  for (const grade of publicCatalog()) {
    for (const topic of grade.topics) assert.ok(topics.has(`${grade.id}:${topic.id}`));
  }
});

test("generated problems match their own keys and miss their distractors", () => {
  for (const skill of listSkills()) {
    for (let i = 0; i < 12; i += 1) {
      const problem = generateOne(skill, rngFromSeed(`${skill.id}-${i}`), []);
      assert.equal(answersMatch(problem, problem.answer), true, skill.id);
      assert.equal(answersMatch(problem, problem.distractor), false, skill.id);
      assert.equal(problem.skillId, skill.id);
    }
  }
});

test("the fixed sample sheet grades three misses and the next sheet targets them", () => {
  const sheet = generateAssignment({
    gradeId: "2",
    topicIds: ["addition", "word-problems"],
    seed: "readme-sample",
    fresh: true,
  });
  assert.equal(sheet.problems[1].prompt, "64 + 16 =");
  assert.equal(sheet.problems[1].answer, "80");
  assert.equal(sheet.problems[1].distractor, "70");
  assert.equal(sheet.problems[7].answer, "94");
  const graded = gradeWork({
    problems: sheet.problems,
    answers: sampleAnswers(sheet.problems),
    skillHistory: {},
  });
  assert.equal(graded.summary, SAMPLE);
  const next = generateAssignment({
    gradeId: "2",
    topicIds: ["addition", "word-problems"],
    seed: "next-sheet",
    retrySkillIds: retrySkills(graded.skillHistory).map((skill) => skill.id),
  });
  assert.match(next.mix, /2 on Addition within 100, 2 on Addition within 100 with regrouping, 2 on Word problems within 100\. Plus 2 new problems/);
  const again = gradeWork({
    problems: next.problems,
    answers: sampleAnswers(next.problems, { miss: false }),
    skillHistory: graded.skillHistory,
  });
  assert.deepEqual(again.cleared.map((skill) => skill.id).sort(), ["g2-add-100", "g2-add-regroup", "g2-word-100"]);
  assert.equal(retrySkills(again.skillHistory).length, 0);
});

test("a single correct answer does not clear a missed skill", () => {
  const once = recordAttempts(
    recordAttempts({}, [{ skillId: "g2-add-100", status: "wrong" }]),
    [{ skillId: "g2-add-100", status: "correct" }],
  );
  assert.equal(retrySkills(once).some((skill) => skill.id === "g2-add-100"), true);
});

test("a miss on the same sheet keeps the skill in the retry set", () => {
  const history = recordAttempts({}, [
    { skillId: "g2-add-100", status: "correct" },
    { skillId: "g2-add-100", status: "wrong" },
  ]);
  const skill = retrySkills(history).find((item) => item.id === "g2-add-100");
  assert.equal(skill.lastCorrect, false);
});

test("fresh sheets use the grade size and only the chosen topics", () => {
  for (const grade of publicCatalog()) {
    const topicIds = [grade.topics[0].id];
    const sheet = generateAssignment({ gradeId: grade.id, topicIds, seed: `size-${grade.id}`, fresh: true });
    assert.equal(sheet.problems.length, grade.sheetSize);
    const allowed = new Set(skillsForTopics(grade.id, topicIds).map((skill) => skill.id));
    for (const problem of sheet.problems) assert.ok(allowed.has(problem.skillId));
    assert.match(sheet.mix, new RegExp(`^${grade.sheetSize} new problems`));
  }
});

test("retry sheets stay shorter on fresh work than on missed skills", () => {
  const grade = getGrade("3");
  const sheet = generateAssignment({
    gradeId: "3",
    topicIds: grade.topics.map((topic) => topic.id),
    seed: "weight",
    retrySkillIds: ["g3-mult-facts"],
  });
  const facts = sheet.problems.filter((problem) => problem.skillId === "g3-mult-facts").length;
  const other = sheet.problems.length - facts;
  assert.ok(facts > other);
  assert.ok(other >= 1);
  assert.match(sheet.mix, /Plus \d+ new problem/);
});

test("answer matching and file parsing", () => {
  const numeric = { answer: "80", mode: "number" };
  assert.equal(answersMatch(numeric, "$80"), true);
  assert.equal(answersMatch(numeric, "1,000"), false);
  assert.equal(answersMatch({ answer: "1000", mode: "number" }, "1,000"), true);
  assert.equal(answersMatch({ answer: "26", mode: "number" }, "26 centimeters"), true);
  assert.equal(answersMatch({ answer: "1/2", mode: "equivalent-fraction" }, "2/4"), true);
  assert.equal(answersMatch({ answer: "1/2", mode: "exact-fraction" }, "2/4"), false);
  assert.equal(answersMatch({ answer: "1/2", mode: "exact-fraction" }, "1/2"), true);
  assert.equal(answersMatch({ answer: "4 R 3", mode: "remainder" }, "4 remainder 3"), true);
  assert.equal(answersMatch({ answer: "2:35", mode: "time" }, "2:35 p.m."), true);
  assert.equal(answersMatch({ answer: "triangle", mode: "text" }, "a triangle!"), true);
  assert.equal(answersMatch(numeric, ""), false);
  assert.equal(numbersAppearInPrompt("6+1", "What is 0.6 plus 1?"), true);
  assert.equal(numbersAppearInPrompt("10+1", "100 + 1"), false);
  assert.equal(safeEval("8+5+8+5"), 26);
  assert.deepEqual(parseAnswerText("2. 70\n5) 87\nProblem 8: 84"), { 2: "70", 5: "87", 8: "84" });
  assert.deepEqual(parseAnswerText("2,70\n8,84", "answers.csv"), { 2: "70", 8: "84" });
  assert.deepEqual(parseAnswerText('{"2":"70"}', "answers.json"), { 2: "70" });
});

test("blank work is not graded and an empty sheet is refused", () => {
  const sheet = generateAssignment({
    gradeId: "2",
    topicIds: ["addition", "word-problems"],
    seed: "readme-sample",
    fresh: true,
  });
  const blank = gradeWork({ problems: sheet.problems, answers: { 1: "   " }, skillHistory: {} });
  assert.equal(blank.ok, false);
  assert.equal(blank.status, 400);
  const empty = gradeWork({ problems: [], answers: {}, skillHistory: {} });
  assert.equal(empty.error, "empty");
});

test("Grok problems are kept only when the expression checks out", () => {
  const local = { number: 1, prompt: "1 + 1 =", answer: "2", distractor: "3", mode: "number", skillId: "x", skillName: "X" };
  assert.equal(verifyGrokProblem({ prompt: "8 + 5 =", expr: "8+6", answer: "13" }, local), null);
  assert.equal(verifyGrokProblem({ prompt: "How many inches are in 3 feet?", expr: "3*12", answer: "36" }, local), null);
  const kept = verifyGrokProblem({ prompt: "8 + 5 =", expr: "8+5", answer: "13" }, local);
  assert.equal(kept.answer, "13");
  const applied = applyGrokProblems({ problems: [local], source: "local" }, [
    { number: 1, prompt: "8 + 5 =", expr: "8+5", answer: "13" },
  ]);
  assert.equal(applied.source, "grok");
  assert.equal(applied.problems[0].prompt, "8 + 5 =");
  const rejected = applyGrokProblems({ problems: [local], source: "local" }, [
    { number: 1, prompt: "8 + 5 =", expr: "9+5", answer: "13" },
  ]);
  assert.equal(rejected.source, "local");
  assert.equal(rejected.problems[0].prompt, "1 + 1 =");
});

test("a Grok note that lectures or contradicts the score is dropped", () => {
  const local = SAMPLE;
  assert.equal(summaryIsSafe(local, local, [2, 5, 8]), true);
  assert.equal(summaryIsSafe(`${local} You should regroup.`, local, [2, 5, 8]), false);
  assert.equal(summaryIsSafe(`Remember the tens. ${local}`, local, [2, 5, 8]), false);
  assert.equal(summaryIsSafe(`${local} Try the next one.`, local, [2, 5, 8]), false);
  assert.equal(summaryIsSafe(local.replace("Missed 3", "Missed 2"), local, [2, 5, 8]), false);
  assert.equal(summaryIsSafe(`${local} Problem 2 is correct.`, local, [2, 5, 8]), false);
});

test("the Grok call puts the key in the header only", async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({ choices: [{ message: { content: "{\"ok\":true}" } }] }), { status: 200 });
  };
  process.env.XAI_API_KEY = "test-key-not-real";
  try {
    await grokChat({ messages: [{ role: "user", content: "hi" }], temperature: 0.2 });
    assert.equal(calls[0].options.headers.Authorization, "Bearer test-key-not-real");
    assert.equal(calls[0].options.body.includes("test-key-not-real"), false);
    assert.equal(String(calls[0].url), "https://api.x.ai/v1/chat/completions");
    const sent = JSON.parse(calls[0].options.body);
    assert.equal(sent.model, "grok-4.7");
    assert.deepEqual(sent.response_format, { type: "json_object" });
    assert.deepEqual(sent.search_parameters, { mode: "off" });
  } finally {
    globalThis.fetch = original;
    delete process.env.XAI_API_KEY;
  }
});

test("readme opens with the run steps, the Grok call, and the sample session", () => {
  const readme = fs.readFileSync(path.join(ROOT, "README.md"), "utf8");
  const opening = readme.split("\n").slice(0, 40).join("\n");
  for (const phrase of [
    "node server.js",
    "localhost:8780",
    "XAI_API_KEY",
    "chat/completions",
    "grok-4.7",
    "Sample session",
    "Load sample misses",
    "Grade this work",
    "Make next sheet",
    "Missed 3 of 8",
    "2. 70",
  ]) {
    assert.match(opening, new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }
  for (const grade of publicCatalog()) {
    const line = `${grade.label}: ${grade.topics.map((topic) => topic.label).join(", ")}`;
    assert.ok(readme.includes(line), line);
  }
});

test("the source tree does not contain an API key", () => {
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else {
        const text = fs.readFileSync(full, "utf8");
        assert.equal(/xai-[A-Za-z0-9]{10,}/.test(text), false, full);
      }
    }
  }
  walk(ROOT);
});

test("demo mode completes generate, upload, grade, and the next sheet over HTTP", async () => {
  delete process.env.XAI_API_KEY;
  const started = startServer({ port: 0, host: "127.0.0.1" });
  const address = await started.listen();
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const health = await request(base, "GET", "/api/health");
    assert.deepEqual(health.body, { ok: true, demo: true, grok: false, model: "grok-4.7" });
    const page = await request(base, "GET", "/");
    assert.equal(page.status, 200);
    assert.match(page.text, /Practice Loop/);
    const hidden = await request(base, "GET", "/../server.js");
    assert.equal(hidden.status, 404);
    const sheet = await request(base, "POST", "/api/assignment", {
      gradeId: "2",
      topicIds: ["addition", "word-problems"],
      seed: "readme-sample",
      fresh: true,
    });
    assert.equal(sheet.status, 200);
    assert.equal(sheet.body.problems.length, 8);
    assert.equal(sheet.body.problems[0].check, undefined);
    const parsed = await request(base, "POST", "/api/parse-answers", {
      text: "2. 70\n5. 87\n8. 84",
      filename: "answers.txt",
    });
    assert.equal(parsed.body.answers["2"], "70");
    const answers = sampleAnswers(sheet.body.problems);
    const graded = await request(base, "POST", "/api/grade", {
      problems: sheet.body.problems,
      answers,
      skillHistory: {},
    });
    assert.equal(graded.body.summary, SAMPLE);
    const photos = await request(base, "POST", "/api/grade", {
      problems: sheet.body.problems,
      answers: {},
      images: [{ mime: "image/png", data: Buffer.from("hello").toString("base64") }],
    });
    assert.equal(photos.status, 400);
    assert.equal(photos.body.error, "photos-need-grok");
    const typedPhoto = await request(base, "POST", "/api/grade", {
      problems: sheet.body.problems,
      answers,
      images: [{ mime: "image/png", data: Buffer.from("hello").toString("base64") }],
      skillHistory: {},
    });
    assert.equal(typedPhoto.status, 200);
    assert.match(typedPhoto.body.photoNote, /Grok key/);
    const next = await request(base, "POST", "/api/assignment", {
      gradeId: "2",
      topicIds: ["addition", "word-problems"],
      seed: "http-next",
      skillHistory: graded.body.skillHistory,
    });
    assert.match(next.body.mix, /Plus 2 new problems/);
    const cleared = await request(base, "POST", "/api/grade", {
      problems: next.body.problems,
      answers: sampleAnswers(next.body.problems, { miss: false }),
      skillHistory: graded.body.skillHistory,
    });
    assert.equal(retrySkills(cleared.body.skillHistory).length, 0);
  } finally {
    await new Promise((resolve) => started.server.close(resolve));
  }
});

test("a failed Grok call falls back to a checked local sheet", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (!String(url).startsWith("https://api.x.ai/")) throw new Error(`unexpected fetch ${url}`);
    return new Response("upstream", { status: 503 });
  };
  process.env.XAI_API_KEY = "test-key-not-real";
  const started = startServer({ port: 0, host: "127.0.0.1" });
  const address = await started.listen();
  try {
    const sheet = await request(`http://127.0.0.1:${address.port}`, "POST", "/api/assignment", {
      gradeId: "K",
      topicIds: ["counting"],
      seed: "fallback",
      fresh: true,
    });
    assert.equal(sheet.status, 200);
    assert.equal(sheet.body.source, "local-fallback");
    assert.match(sheet.body.notice, /written on this computer/);
    assert.equal(JSON.stringify(sheet.body).includes("test-key-not-real"), false);
    assert.equal(sheet.body.problems[0].check, undefined);
    assert.equal(answersMatch(sheet.body.problems[0], sheet.body.problems[0].answer), true);
  } finally {
    globalThis.fetch = original;
    delete process.env.XAI_API_KEY;
    await new Promise((resolve) => started.server.close(resolve));
  }
});
