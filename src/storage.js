// Storage module - all browser.storage.local reads/writes
// Exposes: self.Storage

(function () {
  "use strict";

  // --- Date Revival ---
  // browser.storage.local serializes Date objects as ISO strings.
  // ts-fsrs needs actual Date objects, so we revive them on load.
  function reviveCardDates(card) {
    if (!card) return card;
    if (typeof card.due === "string") card.due = new Date(card.due);
    if (typeof card.last_review === "string") card.last_review = new Date(card.last_review);
    return card;
  }

  function reviveRecord(record) {
    if (!record) return record;
    if (record.card) reviveCardDates(record.card);
    return record;
  }

  // --- Helpers ---
  async function getKey(key) {
    const result = await browser.storage.local.get(key);
    return result[key] || null;
  }

  async function setKey(key, value) {
    await browser.storage.local.set({ [key]: value });
  }

  // --- Problem Cards ---
  async function getProblemCard(slug) {
    const problems = (await getKey("problems")) || {};
    return reviveRecord(problems[slug]) || null;
  }

  async function saveProblemCard(slug, record) {
    const problems = (await getKey("problems")) || {};
    problems[slug] = record;
    await setKey("problems", problems);
  }

  async function getAllProblemCards() {
    const problems = (await getKey("problems")) || {};
    for (const slug of Object.keys(problems)) {
      reviveRecord(problems[slug]);
    }
    return problems;
  }

  // --- Concept Cards ---
  async function getConceptCard(name) {
    const concepts = (await getKey("concepts")) || {};
    return reviveRecord(concepts[name]) || null;
  }

  async function saveConceptCard(name, record) {
    const concepts = (await getKey("concepts")) || {};
    concepts[name] = record;
    await setKey("concepts", concepts);
  }

  async function getAllConceptCards() {
    const concepts = (await getKey("concepts")) || {};
    for (const name of Object.keys(concepts)) {
      reviveRecord(concepts[name]);
    }
    return concepts;
  }

  // --- Problem Metadata Cache ---
  async function getProblemMeta(slug) {
    const metas = (await getKey("problemMeta")) || {};
    return metas[slug] || null;
  }

  async function saveProblemMeta(slug, meta) {
    const metas = (await getKey("problemMeta")) || {};
    metas[slug] = meta;
    await setKey("problemMeta", metas);
  }

  // --- Concept Index (concept name -> [slug, slug, ...]) ---
  async function getConceptIndex() {
    return (await getKey("conceptIndex")) || {};
  }

  async function addToConceptIndex(concept, slug) {
    const index = (await getKey("conceptIndex")) || {};
    if (!index[concept]) {
      index[concept] = [];
    }
    if (!index[concept].includes(slug)) {
      index[concept].push(slug);
    }
    await setKey("conceptIndex", index);
  }

  // --- Review Logs (append-only) ---
  async function appendReviewLog(entry) {
    const logs = (await getKey("reviewLogs")) || [];
    logs.push(entry);
    await setKey("reviewLogs", logs);
  }

  async function getReviewLogs() {
    return (await getKey("reviewLogs")) || [];
  }

  // --- Stats ---
  async function getStats() {
    const problems = (await getKey("problems")) || {};
    const concepts = (await getKey("concepts")) || {};
    return {
      problemCount: Object.keys(problems).length,
      conceptCount: Object.keys(concepts).length,
    };
  }

  // --- Expose ---
  self.Storage = {
    getProblemCard,
    saveProblemCard,
    getAllProblemCards,
    getConceptCard,
    saveConceptCard,
    getAllConceptCards,
    getProblemMeta,
    saveProblemMeta,
    getConceptIndex,
    addToConceptIndex,
    appendReviewLog,
    getReviewLogs,
    getStats,
    reviveCardDates,
  };
})();
