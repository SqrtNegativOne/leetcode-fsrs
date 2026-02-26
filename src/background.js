// Background script - central message router
// Depends on: self.Storage, self.FsrsEngine, self.LeetCodeAPI, self.Suggestion
// All logic flows through here; popup and content script only send messages.

(function () {
  "use strict";

  // --- Message Handler ---
  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const handler = MESSAGE_HANDLERS[message.type];
    if (!handler) {
      sendResponse({ error: "Unknown message type: " + message.type });
      return false;
    }
    handler(message)
      .then(sendResponse)
      .catch((err) => sendResponse({ error: err.message }));
    return true; // async response
  });

  const MESSAGE_HANDLERS = {
    GET_PROBLEM_DATA: handleGetProblemData,
    SUBMIT_REVIEW: handleSubmitReview,
    GET_SUGGESTION: handleGetSuggestion,
    CHECK_SOLVED: handleCheckSolved,
    GET_STATS: handleGetStats,
  };

  // --- Handlers ---

  async function handleGetProblemData(msg) {
    const slug = msg.slug;

    // Try cache first, fall back to API
    let meta = await Storage.getProblemMeta(slug);
    const needsFetch = !meta || (meta.status !== "ac");
    if (needsFetch) {
      try {
        const apiData = await LeetCodeAPI.fetchProblemData(slug);
        meta = {
          slug: apiData.titleSlug,
          title: apiData.title,
          questionId: apiData.questionFrontendId,
          difficulty: apiData.difficulty,
          topicTags: apiData.topicTags || [],
          status: apiData.status,
          isLoggedIn: apiData._isLoggedIn,
          fetchedAt: new Date().toISOString(),
        };
        await Storage.saveProblemMeta(slug, meta);

        // Update concept index
        for (const tag of meta.topicTags) {
          await Storage.addToConceptIndex(tag.name, slug);
        }
      } catch (err) {
        // API failed - use cache if available, otherwise return what we can
        if (!meta) {
          meta = { slug, title: slug.replace(/-/g, " "), topicTags: [], status: null, isLoggedIn: null };
        }
      }
    }

    const problemRecord = await Storage.getProblemCard(slug);

    return {
      slug: meta.slug,
      title: meta.title,
      difficulty: meta.difficulty || "Unknown",
      topicTags: meta.topicTags || [],
      isSolved: meta.status === "ac",
      isLoggedIn: meta.isLoggedIn ?? null,  // null = unknown (API unavailable)
      problemCard: problemRecord,
      hasReviewed: !!problemRecord,
      lastRating: problemRecord?.lastRating || null,
    };
  }

  async function handleSubmitReview(msg) {
    const { slug, buttonIndex } = msg;

    if (![1, 2, 3, 4, 5].includes(Number(buttonIndex))) {
      throw new Error("Invalid button index: " + buttonIndex);
    }

    // Fetch or load problem metadata
    let meta = await Storage.getProblemMeta(slug);
    if (!meta) {
      try {
        const apiData = await LeetCodeAPI.fetchProblemData(slug);
        meta = {
          slug: apiData.titleSlug,
          title: apiData.title,
          questionId: apiData.questionFrontendId,
          difficulty: apiData.difficulty,
          topicTags: apiData.topicTags || [],
          status: apiData.status,
          fetchedAt: new Date().toISOString(),
        };
        await Storage.saveProblemMeta(slug, meta);
        for (const tag of meta.topicTags) {
          await Storage.addToConceptIndex(tag.name, slug);
        }
      } catch {
        meta = { slug, title: slug, topicTags: [] };
      }
    }

    // Load existing cards
    const existingProblem = await Storage.getProblemCard(slug);
    const problemCard = existingProblem?.card || null;

    const conceptCards = {};
    for (const tag of meta.topicTags) {
      const conceptRecord = await Storage.getConceptCard(tag.name);
      conceptCards[tag.name] = conceptRecord?.card || null;
    }

    // Run FSRS scheduling
    const { problemResult, conceptResults } = FsrsEngine.processReview(
      buttonIndex,
      problemCard,
      conceptCards
    );

    const now = new Date().toISOString();

    // Save updated problem card
    await Storage.saveProblemCard(slug, {
      slug,
      card: problemResult.card,
      lastRating: buttonIndex,
      lastReviewedAt: now,
      createdAt: existingProblem?.createdAt || now,
    });

    // Save updated concept cards
    for (const [name, result] of Object.entries(conceptResults)) {
      const existingConcept = await Storage.getConceptCard(name);
      await Storage.saveConceptCard(name, {
        name,
        card: result.card,
        lastRating: buttonIndex,
        lastReviewedAt: now,
        createdAt: existingConcept?.createdAt || now,
        reviewCount: (existingConcept?.reviewCount || 0) + 1,
      });
    }

    // Append review log
    await Storage.appendReviewLog({
      timestamp: now,
      slug,
      buttonIndex,
      problemRating: FsrsEngine.BUTTON_TO_PROBLEM_RATING[buttonIndex],
      conceptsReviewed: meta.topicTags.map((tag) => ({
        name: tag.name,
        rating: FsrsEngine.BUTTON_TO_CONCEPT_RATING[buttonIndex],
      })),
    });

    return {
      success: true,
      nextDue: problemResult.card.due,
    };
  }

  async function handleGetSuggestion() {
    return await Suggestion.getSuggestion();
  }

  async function handleCheckSolved(msg) {
    try {
      const solved = await LeetCodeAPI.isSolved(msg.slug);
      // Update cached meta
      if (solved) {
        const meta = await Storage.getProblemMeta(msg.slug);
        if (meta) {
          meta.status = "ac";
          await Storage.saveProblemMeta(msg.slug, meta);
        }
      }
      return { isSolved: solved };
    } catch {
      return { isSolved: false };
    }
  }

  async function handleGetStats() {
    return await Storage.getStats();
  }
})();
