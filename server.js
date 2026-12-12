import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { parseAnswerText, sampleAnswers } from "./lib/answers.js";
import { publicCatalog, skillById } from "./lib/catalog.js";
import {
  applyGrokProblems,
  askGrokForProblems,
  askGrokForSummary,
  askGrokToTranscribe,
  grokConfigured,
  grokModel,
  summaryIsSafe,
} from "./lib/grok.js";
import { retrySkills } from "./lib/mastery.js";
import { createSheet, gradeWork } from "./lib/session.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, "public");
const BODY_LIMIT = 8 * 1024 * 1024;
const IMAGE_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
};

function loadEnvFile() {
  const file = path.join(ROOT, ".env");
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith("\"") && value.endsWith("\"")) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] == null || process.env[key] === "") process.env[key] = value;
  }
}

loadEnvFile();

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store",
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > BODY_LIMIT) {
        const error = new Error("too-large");
        error.status = 413;
        reject(error);
        req.destroy();
      } else {
        chunks.push(chunk);
      }
    });
    req.on("end", () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        const error = new Error("bad-json");
        error.status = 400;
        reject(error);
      }
    });
    req.on("error", reject);
  });
}

function staticFile(urlPath) {
  const requested = decodeURIComponent(urlPath.split("?")[0]);
  const normal = path.posix.normalize(requested);
  if (normal !== requested) return null;
  const rel = normal === "/" ? "index.html" : normal.replace(/^\/+/, "");
  if (!rel || rel.includes("\0")) return null;
  const full = path.resolve(PUBLIC_DIR, rel);
  const root = path.resolve(PUBLIC_DIR);
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  return full;
}

function validateImages(images) {
  if (images == null) return [];
  if (!Array.isArray(images) || images.length > 4) {
    const error = new Error("bad-image");
    error.status = 400;
    throw error;
  }
  for (const image of images) {
    if (!image || !IMAGE_MIME.has(image.mime) || typeof image.data !== "string") {
      const error = new Error("bad-image");
      error.status = 400;
      throw error;
    }
    if (!image.data || image.data.length > 6_000_000 || !/^[A-Za-z0-9+/=\s]+$/.test(image.data)) {
      const error = new Error("bad-image");
      error.status = 400;
      throw error;
    }
  }
  return images;
}

function hasTypedAnswers(answers) {
  return Object.values(answers || {}).some((value) => String(value ?? "").trim());
}

async function buildAssignment(body) {
  const fresh = Boolean(body.fresh);
  const history = body.skillHistory;
  const retrySkillIds = fresh
    ? []
    : Array.isArray(body.retrySkillIds)
      ? body.retrySkillIds.map(String)
      : retrySkills(history, (id) => skillById(id)?.name || id).map((skill) => skill.id);
  let sheet = createSheet({
    gradeId: body.gradeId,
    topicIds: body.topicIds,
    retrySkillIds,
    recentPrompts: Array.isArray(body.recentPrompts) ? body.recentPrompts.slice(0, 40) : [],
    seed: body.seed,
    fresh,
  });
  sheet = {
    ...sheet,
    id: `sheet-${randomBytes(4).toString("hex")}`,
    createdAt: new Date().toISOString(),
  };
  if (!grokConfigured()) return sheet;
  try {
    const proposed = await askGrokForProblems(sheet);
    return applyGrokProblems(sheet, proposed);
  } catch (error) {
    return {
      ...sheet,
      source: "local-fallback",
      notice: error && (error.status === 401 || error.status === 403)
        ? "Grok refused the key, so this sheet was written on this computer."
        : "Grok did not answer, so this sheet was written on this computer.",
    };
  }
}

async function gradeUpload(body) {
  const images = validateImages(body.images);
  const answers = body.answers && typeof body.answers === "object" ? body.answers : {};
  const typed = hasTypedAnswers(answers);
  if (images.length && !grokConfigured() && !typed) {
    return { status: 400, body: { error: "photos-need-grok" } };
  }
  let transcribed = new Map();
  let photoNote = null;
  if (images.length && grokConfigured()) {
    try {
      transcribed = await askGrokToTranscribe(images, Array.isArray(body.problems) ? body.problems : []);
    } catch {
      if (!typed) return { status: 400, body: { error: "photos-need-grok" } };
      photoNote = "The photo could not be read. Typed answers were graded.";
    }
  } else if (images.length) {
    photoNote = "Photos need a Grok key. Typed answers were graded.";
  }
  const graded = gradeWork({
    problems: body.problems,
    answers,
    transcribed,
    skillHistory: body.skillHistory,
  });
  if (!graded.ok) return { status: graded.status, body: { error: graded.error } };
  let summary = graded.summary;
  if (grokConfigured()) {
    try {
      const wrong = graded.results
        .filter((result) => result.status === "wrong")
        .map((result) => ({ number: result.number, skill: result.skillName, note: result.note }));
      const rewritten = await askGrokForSummary(graded.summary, wrong);
      const numbers = wrong.map((item) => item.number);
      if (summaryIsSafe(rewritten, graded.summary, numbers)) summary = rewritten.trim();
    } catch {
      summary = graded.summary;
    }
  }
  return {
    status: 200,
    body: {
      results: graded.results,
      summary,
      skillHistory: graded.skillHistory,
      cleared: graded.cleared,
      photoNote,
    },
  };
}

async function handle(req, res) {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (req.method === "GET" && url.pathname === "/api/health") {
    const grok = grokConfigured();
    sendJson(res, 200, { ok: true, demo: !grok, grok, model: grokModel() });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/catalog") {
    sendJson(res, 200, { grades: publicCatalog() });
    return;
  }
  if (req.method === "POST" && url.pathname.startsWith("/api/")) {
    const body = await readBody(req);
    if (url.pathname === "/api/retry-skills") {
      const skills = retrySkills(body.skillHistory, (id) => skillById(id)?.name || id);
      sendJson(res, 200, { skills });
      return;
    }
    if (url.pathname === "/api/assignment") {
      const sheet = await buildAssignment(body);
      sendJson(res, 200, sheet);
      return;
    }
    if (url.pathname === "/api/grade") {
      const graded = await gradeUpload(body);
      sendJson(res, graded.status, graded.body);
      return;
    }
    if (url.pathname === "/api/sample-answers") {
      if (!Array.isArray(body.problems)) {
        sendJson(res, 400, { error: "empty" });
        return;
      }
      sendJson(res, 200, { answers: sampleAnswers(body.problems, { miss: body.miss !== false }) });
      return;
    }
    if (url.pathname === "/api/parse-answers") {
      try {
        sendJson(res, 200, { answers: parseAnswerText(body.text || "", body.filename || "") });
      } catch {
        sendJson(res, 400, { error: "bad-answers" });
      }
      return;
    }
    sendJson(res, 404, { error: "not-found" });
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    sendJson(res, 405, { error: "method" });
    return;
  }
  const file = staticFile(url.pathname);
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    sendJson(res, 404, { error: "not-found" });
    return;
  }
  const data = fs.readFileSync(file);
  const headers = {
    "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
    "Content-Length": data.length,
    "Cache-Control": "no-cache",
    "X-Content-Type-Options": "nosniff",
  };
  if (path.extname(file) === ".html") {
    headers["Content-Security-Policy"] = "default-src 'self'; style-src 'self'; script-src 'self'";
  }
  res.writeHead(req.method === "HEAD" ? 200 : 200, headers);
  res.end(req.method === "HEAD" ? undefined : data);
}

export function startServer({ port = 8780, host = "127.0.0.1" } = {}) {
  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      if (res.headersSent) {
        res.end();
        return;
      }
      const status = error.status || 500;
      sendJson(res, status, { error: status === 500 ? "error" : error.message || "error" });
    });
  });
  return {
    server,
    listen() {
      return new Promise((resolve) => {
        server.listen(port, host, () => resolve(server.address()));
      });
    },
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 8780);
  const host = process.env.HOST || "127.0.0.1";
  startServer({ port, host }).listen().then(() => {
    const shown = host === "0.0.0.0" ? "localhost" : host;
    console.log(`Practice Loop at http://${shown}:${port}`);
  });
}
