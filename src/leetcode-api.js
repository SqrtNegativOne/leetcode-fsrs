// LeetCode API - GraphQL queries for problem data
// Exposes: self.LeetCodeAPI

(function () {
  "use strict";

  const GRAPHQL_URL = "https://leetcode.com/graphql";

  const QUESTION_DATA_QUERY = `
    query questionData($titleSlug: String!) {
      userStatus {
        isSignedIn
      }
      question(titleSlug: $titleSlug) {
        questionId
        questionFrontendId
        title
        titleSlug
        difficulty
        status
        topicTags {
          name
          slug
        }
      }
    }
  `;

  // Fetch problem metadata from LeetCode's GraphQL API.
  // Returns: { questionId, title, titleSlug, difficulty, status, topicTags }
  // status: "ac" = solved, "notac" = attempted, null = never attempted
  async function fetchProblemData(slug) {
    const response = await fetch(GRAPHQL_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        query: QUESTION_DATA_QUERY,
        variables: { titleSlug: slug },
      }),
    });

    if (!response.ok) {
      throw new Error(`LeetCode API error: ${response.status}`);
    }

    const json = await response.json();
    if (json.errors) {
      throw new Error(`GraphQL error: ${json.errors[0].message}`);
    }

    const question = json.data.question;
    question._isLoggedIn = json.data.userStatus?.isSignedIn ?? false;
    return question;
  }

  // Convenience: check if a problem is solved
  async function isSolved(slug) {
    try {
      const data = await fetchProblemData(slug);
      return data && data.status === "ac";
    } catch {
      return false;
    }
  }

  self.LeetCodeAPI = {
    fetchProblemData,
    isSolved,
  };
})();
