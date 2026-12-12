const STORAGE_KEY = "practice-loop.v1";

let catalog = [];
let health = { demo: true, grok: false, model: "grok-4.7" };
let retry = [];
let images = [];
let busy = false;
let errorText = "";
let state = loadState();

function loadState() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "");
    if (!parsed || parsed.version !== 1) throw new Error("reset");
    parsed.rounds = Array.isArray(parsed.rounds) ? parsed.rounds.slice(0, 40) : [];
    parsed.topics = Array.isArray(parsed.topics) ? parsed.topics : ["addition"];
    parsed.skillHistory = parsed.skillHistory || {};
    return parsed;
  } catch {
    return {
      version: 1,
      gradeId: "2",
      topics: ["addition"],
      rounds: [],
      skillHistory: {},
      viewingId: null,
      showKey: false,
    };
  }
}

function save() {
  const copy = {
    ...state,
    rounds: state.rounds.slice(0, 40).map((round) => ({
      ...round,
      problems: round.problems.map((problem) => ({ ...problem })),
    })),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(copy));
}

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null) continue;
    if (key === "class") el.className = value;
    else if (key === "value") el.value = value;
    else if (key === "checked") el.checked = Boolean(value);
    else if (key === "disabled") el.disabled = Boolean(value);
    else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2), value);
    else if (value !== false) el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

function currentRound() {
  return state.rounds.find((round) => round.id === state.viewingId) || null;
}

function currentGrade() {
  return catalog.find((grade) => grade.id === state.gradeId) || catalog[0];
}

async function api(pathname, body) {
  const response = await fetch(pathname, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : undefined);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "request failed");
    error.data = data;
    throw error;
  }
  return data;
}

function messageFor(error) {
  const code = error?.data?.error;
  if (code === "photos-need-grok") return "Photos need a Grok key. Type the answers, upload a text file, or load the sample.";
  if (code === "blank") return "There is nothing to grade yet. Add answers, then grade again.";
  if (code === "no-topics") return "Pick at least one topic.";
  return "That did not work. Try again.";
}

async function refreshRetry() {
  const data = await api("/api/retry-skills", { skillHistory: state.skillHistory });
  retry = data.skills || [];
}

async function makeSheet({ seed, fresh }) {
  if (!state.topics.length) {
    errorText = "Pick at least one topic.";
    render();
    return;
  }
  busy = true;
  errorText = "";
  render();
  try {
    const recentPrompts = state.rounds
      .slice(0, 3)
      .flatMap((round) => round.problems.map((problem) => problem.prompt))
      .slice(0, 40);
    const sheet = await api("/api/assignment", {
      gradeId: state.gradeId,
      topicIds: state.topics,
      skillHistory: state.skillHistory,
      recentPrompts,
      seed,
      fresh: Boolean(fresh),
    });
    const round = {
      ...sheet,
      sheetNumber: state.rounds.length + 1,
      answers: {},
      results: null,
      summary: "",
      photoNote: null,
      cleared: [],
    };
    state.rounds.unshift(round);
    state.rounds = state.rounds.slice(0, 40);
    state.viewingId = round.id;
    state.showKey = false;
    images = [];
    save();
    await refreshRetry();
  } catch (error) {
    errorText = messageFor(error);
  } finally {
    busy = false;
    render();
  }
}

async function gradeRound() {
  const round = currentRound();
  if (!round) return;
  busy = true;
  errorText = "";
  render();
  try {
    const graded = await api("/api/grade", {
      problems: round.problems,
      answers: round.answers,
      images,
      skillHistory: state.skillHistory,
    });
    round.results = graded.results;
    round.summary = graded.summary;
    round.photoNote = graded.photoNote;
    round.cleared = graded.cleared || [];
    state.skillHistory = graded.skillHistory;
    images = [];
    save();
    await refreshRetry();
  } catch (error) {
    errorText = messageFor(error);
  } finally {
    busy = false;
    render();
  }
}

async function fillSample(miss) {
  const round = currentRound();
  if (!round) return;
  const data = await api("/api/sample-answers", { problems: round.problems, miss });
  round.answers = data.answers;
  save();
  render();
}

function downloadAnswers() {
  const round = currentRound();
  if (!round) return;
  const text = `${round.problems.map((problem) => `${problem.number}. ${problem.answer}`).join("\n")}\n`;
  const link = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/plain" })), download: "answers.txt" });
  link.click();
  URL.revokeObjectURL(link.href);
}

async function shrinkImage(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return { mime: "image/jpeg", data, name: file.name };
}

async function takeFiles(files) {
  const round = currentRound();
  if (!round) return;
  for (const file of files) {
    if (file.type.startsWith("image/")) {
      if (images.length >= 4) {
        errorText = "Only 4 photos can be graded at a time.";
        break;
      }
      images.push(await shrinkImage(file));
    } else {
      const parsed = await api("/api/parse-answers", { text: await file.text(), filename: file.name });
      round.answers = { ...round.answers, ...parsed.answers };
      errorText = `Loaded ${Object.keys(parsed.answers).length} answers from ${file.name}.`;
    }
  }
  save();
}

function setGrade(id) {
  state.gradeId = id;
  const grade = catalog.find((item) => item.id === id);
  const keep = state.topics.filter((topic) => grade.topics.some((item) => item.id === topic));
  state.topics = keep.length ? keep : [grade.topics[0].id];
  save();
  render();
}

function renderMode() {
  const mode = document.querySelector("#mode");
  mode.replaceChildren(health.grok
    ? "Grok is on. Problem wording and photo reading use Grok. Scores stay on this computer."
    : "Demo mode — sheets and grading run on this computer, without Grok.");
}

function step(label, mode) {
  return h("li", { class: mode || "" }, label);
}

function renderSidebar() {
  const grade = currentGrade();
  const root = document.querySelector("#sidebar");
  root.replaceChildren(
    h("button", {
      type: "button",
      class: "primary wide",
      "data-action": "sample-session",
      disabled: busy,
    }, "Load sample session"),
    h("fieldset", { class: "block" },
      h("legend", {}, "Grade"),
      h("div", { class: "grades" }, catalog.map((item) => h("button", {
        type: "button",
        class: item.id === state.gradeId ? "grade on" : "grade",
        "data-grade": item.id,
        "aria-pressed": item.id === state.gradeId ? "true" : "false",
      }, item.id === "K" ? "K" : item.id))),
    ),
    h("fieldset", { class: "block" },
      h("legend", {}, "Topics"),
      grade.topics.map((topic) => {
        const on = state.topics.includes(topic.id);
        return h("label", { class: on ? "topic on" : "topic" },
          h("input", { type: "checkbox", "data-topic": topic.id, checked: on }),
          h("span", { class: "topic-name" }, topic.label),
          h("span", { class: "topic-blurb" }, topic.blurb));
      }),
    ),
    h("button", {
      type: "button",
      class: "primary wide",
      "data-action": "generate",
      disabled: busy,
    }, "Generate sheet"),
    h("section", { class: "retry" },
      h("h2", {}, "Retry set"),
      retry.length
        ? retry.map((skill) => h("article", {},
          h("strong", {}, skill.name),
          h("p", {}, skill.lastCorrect === false
            ? "Missed on the latest sheet."
            : `${skill.recentCorrect} of ${skill.recentNeeded} recent answers correct.`)))
        : h("p", {}, "Nothing is waiting for another try."),
    ),
    h("section", { class: "history" },
      h("h2", {}, "History on this browser"),
      state.rounds.length
        ? state.rounds.map((round) => h("button", {
          type: "button",
          class: round.id === state.viewingId ? "on" : "",
          "data-view": round.id,
        }, `${round.gradeLabel} · sheet ${round.sheetNumber}`, h("br"), historyLine(round)))
        : h("p", {}, "No sheets yet."),
      h("button", { type: "button", "data-action": "clear" }, "Clear saved history"),
    ),
    h("details", {},
      h("summary", {}, "Topics for every grade"),
      catalog.map((item) => h("p", {}, h("strong", {}, item.label), `: ${item.topics.map((topic) => topic.label).join(", ")}`)),
    ),
    h("p", { class: "fine" }, "History stays in this browser. No name, school, or account."),
  );
}

function historyLine(round) {
  if (!round.results) return "Not graded yet";
  const missed = round.results.filter((result) => result.status === "wrong").length;
  return missed === 0 ? "All correct" : `Missed ${missed}`;
}

function renderWork(round) {
  const graded = Boolean(round.results);
  return h("div", { class: "work" },
    graded ? h("button", { type: "button", class: "primary", "data-action": "next", disabled: busy }, "Make next sheet") : null,
    graded ? h("button", { type: "button", "data-action": "fresh", disabled: busy }, "Generate a fresh sheet") : h("button", { type: "button", "data-action": "generate", disabled: busy }, "Generate sheet"),
    h("button", { type: "button", "data-action": "sample-misses", disabled: busy }, "Load sample misses"),
    h("button", { type: "button", "data-action": "sample-correct", disabled: busy }, "Load all correct"),
    h("button", { type: "button", "data-action": "toggle-key" }, state.showKey ? "Hide answer key" : "Show answer key"),
    h("button", { type: "button", "data-action": "print" }, "Print"),
    h("button", { type: "button", "data-action": "upload" }, "Upload answers or photos"),
    h("button", { type: "button", "data-action": "download" }, "Download answer file"),
    h("button", { type: "button", class: graded ? "" : "primary", "data-action": "grade", disabled: busy }, graded ? "Grade again" : "Grade this work"),
  );
}

function renderSheet(round) {
  const graded = Boolean(round.results);
  return h("article", { class: "sheet" },
    h("p", { class: "kicker" }, `Practice sheet ${round.sheetNumber}`),
    h("h2", {}, round.gradeLabel),
    h("p", { class: "topics-line" }, round.topicLabels.join(" · ")),
    h("ol", { class: "problems" }, round.problems.map((problem) => {
      const result = graded ? round.results.find((item) => item.number === problem.number) : null;
      return h("li", { class: "problem" },
        h("span", {}, String(problem.number)),
        h("div", {},
          h("p", { class: "prompt" }, problem.prompt),
          h("input", {
            class: "js-answer",
            "data-number": String(problem.number),
            value: round.answers[String(problem.number)] || "",
            "aria-label": `Answer ${problem.number}`,
          }),
          result && result.note ? h("p", { class: "note" }, result.note) : null,
          state.showKey ? h("p", { class: "key" }, problem.answer) : null,
        ));
    })),
  );
}

function renderSummary(round) {
  const wrong = (round.results || []).filter((result) => result.status === "wrong");
  return h("section", { class: "summary" },
    h("h2", {}, "Grade note"),
    h("p", {}, round.summary),
    wrong.map((result) => h("article", {},
      h("h3", {}, `Problem ${result.number} · ${result.skillName}`),
      h("p", {}, result.note))),
    round.cleared?.length ? h("p", {}, `Left the retry set: ${round.cleared.map((skill) => skill.name).join(", ")}.`) : null,
    round.photoNote ? h("p", {}, round.photoNote) : null,
  );
}

function renderMain() {
  const round = currentRound();
  const graded = Boolean(round?.results);
  const main = document.querySelector("#main");
  const steps = h("ol", { class: "steps" },
    step("1. Generate", round ? "done" : "on"),
    step("2. Add the work", graded ? "done" : round ? "on" : ""),
    step("3. Grade", graded ? "done" : ""),
    step("4. Next sheet", graded ? "on" : ""),
  );
  if (!round) {
    main.replaceChildren(steps, h("section", { class: "empty" },
      h("h2", {}, "Make a sheet"),
      h("p", {}, "Pick a grade and at least one topic, then generate a sheet. Or load the sample session.")));
    return;
  }
  const banner = h("p", { class: "mix" }, round.mix);
  const notice = round.notice ? h("p", { class: "notice" }, round.notice) : null;
  const hint = h("p", { class: "hint" }, images.length
    ? `${images.length} photo${images.length === 1 ? "" : "s"} ready. ${images.map((image) => image.name).join(", ")}`
    : "Photos of handwritten pages are graded when a Grok key is set. In demo mode, type the answers, upload a text file, or load the sample.");
  const error = errorText ? h("p", { class: "error" }, errorText) : null;
  const parts = graded
    ? [steps, error, renderSummary(round), notice, banner, renderWork(round), hint, renderSheet(round)]
    : [steps, error, notice, banner, renderSheet(round), renderWork(round), hint];
  main.replaceChildren(...parts.filter(Boolean));
}

function render() {
  if (!catalog.length) return;
  renderMode();
  renderSidebar();
  renderMain();
}

document.addEventListener("click", (event) => {
  const grade = event.target.closest("[data-grade]");
  if (grade) {
    setGrade(grade.dataset.grade);
    return;
  }
  const view = event.target.closest("[data-view]");
  if (view) {
    state.viewingId = view.dataset.view;
    images = [];
    save();
    render();
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  if (action === "sample-session") {
    state.gradeId = "2";
    state.topics = ["addition", "word-problems"];
    save();
    makeSheet({ seed: "readme-sample", fresh: true });
  } else if (action === "generate") {
    makeSheet({ fresh: false });
  } else if (action === "fresh") {
    makeSheet({ fresh: true });
  } else if (action === "next") {
    makeSheet({ fresh: false });
  } else if (action === "sample-misses") {
    fillSample(true);
  } else if (action === "sample-correct") {
    fillSample(false);
  } else if (action === "grade") {
    gradeRound();
  } else if (action === "toggle-key") {
    state.showKey = !state.showKey;
    save();
    render();
  } else if (action === "print") {
    window.print();
  } else if (action === "download") {
    downloadAnswers();
  } else if (action === "upload") {
    document.querySelector("#file").click();
  } else if (action === "clear") {
    if (confirm("Clear saved history on this browser?")) {
      state = {
        version: 1,
        gradeId: state.gradeId,
        topics: state.topics,
        rounds: [],
        skillHistory: {},
        viewingId: null,
        showKey: false,
      };
      images = [];
      retry = [];
      errorText = "";
      save();
      render();
    }
  }
});

document.addEventListener("change", (event) => {
  const box = event.target.closest("[data-topic]");
  if (!box) return;
  const set = new Set(state.topics);
  if (box.checked) set.add(box.dataset.topic);
  else set.delete(box.dataset.topic);
  state.topics = currentGrade().topics.map((topic) => topic.id).filter((id) => set.has(id));
  save();
  render();
});

document.addEventListener("input", (event) => {
  const field = event.target.closest(".js-answer");
  if (!field) return;
  const round = currentRound();
  if (!round) return;
  round.answers[field.dataset.number] = field.value;
  save();
});

document.querySelector("#file").addEventListener("change", async (event) => {
  const files = [...event.target.files];
  event.target.value = "";
  try {
    await takeFiles(files);
  } catch (error) {
    errorText = messageFor(error);
  }
  render();
});

const boot = Promise.all([api("/api/health"), api("/api/catalog")])
  .then(async ([healthData, catalogData]) => {
    health = healthData;
    catalog = catalogData.grades;
    if (!currentGrade()) state.gradeId = catalog[0].id;
    await refreshRetry();
    render();
  })
  .catch(() => {
    document.querySelector("#main").replaceChildren(h("p", { class: "error" }, "The page could not load the catalog."));
  });

void boot;
