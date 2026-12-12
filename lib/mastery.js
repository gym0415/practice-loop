export const RECENT_CORRECT_NEEDED = 2;

export function normalizeHistory(history) {
  const out = {};
  if (!history || typeof history !== "object" || Array.isArray(history)) return out;
  for (const [id, attempts] of Object.entries(history)) {
    if (!Array.isArray(attempts)) continue;
    const clean = attempts.filter((value) => value === true || value === false);
    if (clean.length) out[id] = clean.slice(-20);
  }
  return out;
}

export function recordAttempts(history, results) {
  const next = normalizeHistory(history);
  const grouped = new Map();
  for (const result of results || []) {
    if (result.status !== "correct" && result.status !== "wrong") continue;
    if (!result.skillId) continue;
    if (!grouped.has(result.skillId)) grouped.set(result.skillId, { correct: 0, wrong: 0 });
    grouped.get(result.skillId)[result.status === "correct" ? "correct" : "wrong"] += 1;
  }
  for (const [skillId, bucket] of grouped) {
    const list = next[skillId] ? [...next[skillId]] : [];
    for (let i = 0; i < bucket.correct; i += 1) list.push(true);
    for (let i = 0; i < bucket.wrong; i += 1) list.push(false);
    next[skillId] = list.slice(-20);
  }
  return next;
}

export function retrySkills(history, nameOf = (id) => id) {
  const skills = [];
  for (const [id, attempts] of Object.entries(normalizeHistory(history))) {
    if (!attempts.some((value) => value === false)) continue;
    const recent = attempts.slice(-RECENT_CORRECT_NEEDED);
    const mastered = recent.length >= RECENT_CORRECT_NEEDED && recent.every(Boolean);
    if (mastered) continue;
    skills.push({
      id,
      name: nameOf(id),
      recentCorrect: recent.filter(Boolean).length,
      recentNeeded: RECENT_CORRECT_NEEDED,
      lastCorrect: attempts.at(-1) === true,
    });
  }
  skills.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return skills;
}

export function clearedSkills(before, after, nameOf) {
  const still = new Set(retrySkills(after, nameOf).map((skill) => skill.id));
  return retrySkills(before, nameOf)
    .filter((skill) => !still.has(skill.id))
    .map((skill) => skill.id);
}
