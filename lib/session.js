import { answersMatch, lookupAnswer } from "./answers.js";
import { skillById } from "./catalog.js";
import { generateAssignment } from "./generate.js";
import { clearedSkills, recordAttempts } from "./mastery.js";

function skillName(id) {
  return skillById(id)?.name || id;
}

export function createSheet(options) {
  return generateAssignment(options);
}

export function gradeWork({ problems, answers, transcribed, skillHistory }) {
  if (!Array.isArray(problems) || problems.length === 0) {
    return { ok: false, status: 400, error: "empty" };
  }
  const photo = transcribed instanceof Map ? transcribed : new Map();
  const results = problems.map((problem) => {
    const number = Number(problem.number);
    const typed = lookupAnswer(answers, number).trim();
    const fromPhoto = photo.get(number);
    let given = typed;
    if (!given && fromPhoto && !fromPhoto.unreadable) given = fromPhoto.text || "";
    let status;
    if (!typed && fromPhoto?.unreadable) status = "unreadable";
    else if (String(given).trim() === "") status = "blank";
    else status = answersMatch(problem, given) ? "correct" : "wrong";
    const note = status === "wrong"
      ? `Answered ${String(given).trim()}. The answer is ${problem.answer}.`
      : status === "unreadable"
        ? "This line could not be read."
        : "";
    return {
      number,
      skillId: problem.skillId,
      skillName: problem.skillName,
      status,
      given: String(given).trim(),
      answer: problem.answer,
      note,
    };
  });
  const scored = results.filter((result) => result.status === "correct" || result.status === "wrong");
  if (!scored.length) return { ok: false, status: 400, error: "blank" };
  const wrong = results.filter((result) => result.status === "wrong");
  const unread = results.filter((result) => result.status === "unreadable");
  let summary = wrong.length === 0
    ? `All ${scored.length} answers are correct.`
    : `Missed ${wrong.length} of ${scored.length}. ${wrong.map((result) => `Problem ${result.number} — ${result.skillName}.`).join(" ")}`;
  if (unread.length) {
    summary += ` ${unread.map((result) => `Problem ${result.number} could not be read.`).join(" ")}`;
  }
  const history = recordAttempts(skillHistory, results);
  const cleared = clearedSkills(skillHistory, history, skillName).map((id) => ({
    id,
    name: skillName(id),
  }));
  return { ok: true, results, summary: summary.trim(), skillHistory: history, cleared };
}
