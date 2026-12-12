import { shuffle } from "./rng.js";

function fillSkills(pool, count, rng) {
  const out = [];
  if (!pool.length || count <= 0) return out;
  let bag = [];
  while (out.length < count) {
    if (!bag.length) bag = shuffle(pool, rng);
    out.push(bag.pop());
  }
  return out;
}

export function planSheet(sheetSize, topicSkillIds, retrySkillIds, rng) {
  const topics = [...new Set(topicSkillIds)];
  const retry = [...new Set(retrySkillIds)].filter((id) => topics.includes(id));
  if (!topics.length) {
    return { slots: [], freshCount: 0, freshOnly: true, retryList: [], total: 0 };
  }
  if (!retry.length) {
    const slots = fillSkills(topics, sheetSize, rng).map((skillId) => ({ skillId, role: "fresh" }));
    return { slots, freshCount: slots.length, freshOnly: true, retryList: [], total: slots.length };
  }

  const cap = 12;
  let per = 2;
  let fresh = Math.max(1, Math.round(sheetSize * 0.3));
  let retryN = retry.length * per;

  const fitFresh = () => {
    retryN = retry.length * per;
    if (fresh >= retryN) fresh = Math.max(1, retryN - 1);
    while (retryN + fresh > cap && fresh > 1) fresh -= 1;
    while (retryN + fresh > cap && per > 1) {
      per -= 1;
      retryN = retry.length * per;
      if (fresh >= retryN) fresh = Math.max(1, retryN - 1);
    }
    while (retryN + fresh > cap && fresh > 0) fresh -= 1;
  };
  fitFresh();

  while (retryN + fresh < Math.min(sheetSize, cap) && per < 8) {
    const nextPer = per + 1;
    const nextRetry = retry.length * nextPer;
    let nextFresh = fresh;
    if (nextFresh >= nextRetry) nextFresh = Math.max(1, nextRetry - 1);
    if (nextRetry + nextFresh > cap || nextFresh >= nextRetry) break;
    per = nextPer;
    retryN = nextRetry;
    fresh = nextFresh;
  }

  const freshPool = topics.filter((id) => !retry.includes(id));
  const pool = freshPool.length ? freshPool : topics;
  const retrySlots = [];
  for (const id of retry) {
    for (let i = 0; i < per; i += 1) retrySlots.push({ skillId: id, role: "retry" });
  }
  const freshSlots = fillSkills(pool, fresh, rng).map((skillId) => ({ skillId, role: "fresh" }));
  return {
    slots: shuffle([...retrySlots, ...freshSlots], rng),
    freshCount: freshSlots.length,
    freshOnly: false,
    retryList: retry.map((id) => ({ id, count: per })),
    total: retrySlots.length + freshSlots.length,
  };
}
