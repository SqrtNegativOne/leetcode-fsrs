// FSRS Engine - wraps ts-fsrs for our 5-button rating system
// Depends on: self.FSRS (from ts-fsrs UMD)
// Exposes: self.FsrsEngine

(function () {
  "use strict";

  const { createEmptyCard, fsrs, Rating, State } = self.FSRS;

  // Create a single FSRS instance with default parameters
  const f = fsrs();

  // --- Rating Mapping ---
  // Our 5 buttons map to FSRS's 4 ratings differently for problems vs concepts.
  //
  // Button 1: "Couldn't do it"           -> Problem: Again, Concept: Again
  // Button 2: "Right direction"           -> Problem: Again, Concept: Hard
  // Button 3: "Barely did it"             -> Problem: Hard,  Concept: Hard
  // Button 4: "Could do it"              -> Problem: Good,  Concept: Good
  // Button 5: "Easily did it"            -> Problem: Easy,  Concept: Easy

  const BUTTON_TO_PROBLEM_RATING = {
    1: Rating.Again,
    2: Rating.Again,
    3: Rating.Hard,
    4: Rating.Good,
    5: Rating.Easy,
  };

  const BUTTON_TO_CONCEPT_RATING = {
    1: Rating.Again,
    2: Rating.Hard,
    3: Rating.Hard,
    4: Rating.Good,
    5: Rating.Easy,
  };

  function createNewCard() {
    return createEmptyCard();
  }

  // Process a review for a problem and all its associated concepts.
  // Returns: {
  //   problemResult: { card, log },
  //   conceptResults: { [conceptName]: { card, log } }
  // }
  function processReview(buttonIndex, problemCard, conceptCards) {
    const now = new Date();
    const problemRating = BUTTON_TO_PROBLEM_RATING[buttonIndex];
    const conceptRating = BUTTON_TO_CONCEPT_RATING[buttonIndex];

    // Review the problem card
    const pCard = problemCard || createEmptyCard(now);
    const problemResult = f.next(pCard, now, problemRating);

    // Review each concept card
    const conceptResults = {};
    for (const [name, card] of Object.entries(conceptCards)) {
      const cCard = card || createEmptyCard(now);
      conceptResults[name] = f.next(cCard, now, conceptRating);
    }

    return { problemResult, conceptResults };
  }

  // Get current retrievability (0.0 to 1.0) for a card.
  // New/null cards return 0 (treat as "needs review").
  function getRetrievability(card) {
    if (!card || card.state === State.New) return 0;
    return f.get_retrievability(card, new Date(), false);
  }

  function getFsrsInstance() {
    return f;
  }

  self.FsrsEngine = {
    createNewCard,
    processReview,
    getRetrievability,
    getFsrsInstance,
    BUTTON_TO_PROBLEM_RATING,
    BUTTON_TO_CONCEPT_RATING,
  };
})();
