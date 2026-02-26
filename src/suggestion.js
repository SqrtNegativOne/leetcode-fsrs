// Suggestion Engine - finds the weakest concept and suggests a problem
// Depends on: self.Storage, self.FsrsEngine
// Exposes: self.Suggestion

(function () {
  "use strict";

  // Returns a suggestion object or null if no data exists.
  // {
  //   concept: { name, retrievability },
  //   problem: { slug, title, difficulty, due, isNew },
  //   reason: string
  // }
  async function getSuggestion() {
    const allConcepts = await Storage.getAllConceptCards();
    const conceptNames = Object.keys(allConcepts);

    if (conceptNames.length === 0) return null;

    const now = new Date();

    // Score each concept by retrievability (lower = weaker)
    const scored = conceptNames.map((name) => {
      const card = allConcepts[name].card;
      const retrievability = FsrsEngine.getRetrievability(card);
      return { name, retrievability };
    });

    scored.sort((a, b) => a.retrievability - b.retrievability);

    const conceptIndex = await Storage.getConceptIndex();
    const allProblems = await Storage.getAllProblemCards();

    // Try each concept from weakest to strongest, find a due problem
    for (const concept of scored) {
      const slugs = conceptIndex[concept.name] || [];
      if (slugs.length === 0) continue;

      const candidates = [];
      for (const slug of slugs) {
        const record = allProblems[slug];
        if (!record) {
          // Known problem but never reviewed - high priority
          candidates.push({ slug, due: new Date(0), isNew: true });
        } else {
          const card = record.card;
          if (card && card.due <= now) {
            candidates.push({ slug, due: card.due, isNew: false });
          }
        }
      }

      if (candidates.length === 0) continue;

      // New problems first, then most overdue
      candidates.sort((a, b) => {
        if (a.isNew && !b.isNew) return -1;
        if (!a.isNew && b.isNew) return 1;
        return a.due - b.due;
      });

      const best = candidates[0];
      const meta = await Storage.getProblemMeta(best.slug);
      const pct = Math.round(concept.retrievability * 100);

      return {
        concept: { name: concept.name, retrievability: concept.retrievability },
        problem: {
          slug: best.slug,
          title: meta?.title || best.slug.replace(/-/g, " "),
          difficulty: meta?.difficulty || "Unknown",
          due: best.due,
          isNew: best.isNew,
        },
        reason: best.isNew
          ? `Weakest concept: "${concept.name}" (${pct}%). Try this unseen problem.`
          : `Weakest concept: "${concept.name}" (${pct}%). This problem is overdue.`,
      };
    }

    // No due problems for any concept - suggest soonest upcoming from weakest
    for (const concept of scored) {
      const slugs = conceptIndex[concept.name] || [];
      if (slugs.length === 0) continue;

      const upcoming = [];
      for (const slug of slugs) {
        const record = allProblems[slug];
        if (record && record.card) {
          upcoming.push({ slug, due: record.card.due });
        }
      }
      if (upcoming.length === 0) continue;

      upcoming.sort((a, b) => a.due - b.due);
      const best = upcoming[0];
      const meta = await Storage.getProblemMeta(best.slug);
      const pct = Math.round(concept.retrievability * 100);

      return {
        concept: { name: concept.name, retrievability: concept.retrievability },
        problem: {
          slug: best.slug,
          title: meta?.title || best.slug.replace(/-/g, " "),
          difficulty: meta?.difficulty || "Unknown",
          due: best.due,
          isNew: false,
        },
        reason: `Nothing overdue. Weakest: "${concept.name}" (${pct}%). Next review: ${formatRelative(best.due)}.`,
      };
    }

    return null;
  }

  function formatRelative(date) {
    const now = new Date();
    const diffMs = date - now;
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays < 0) return `${Math.abs(diffDays)}d overdue`;
    if (diffDays === 0) return "today";
    if (diffDays === 1) return "tomorrow";
    return `in ${diffDays}d`;
  }

  self.Suggestion = { getSuggestion };
})();
