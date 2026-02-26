// Popup script - UI logic for both rating and suggestion modes
// Communicates with background.js via browser.runtime.sendMessage

(function () {
  "use strict";

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const views = {
    loading: $("#loading"),
    rating: $("#rating-view"),
    suggestion: $("#suggestion-view"),
    onboarding: $("#onboarding-view"),
  };

  function showView(name) {
    Object.values(views).forEach((v) => v.classList.add("hidden"));
    views[name].classList.remove("hidden");
  }

  function setLoginBanner(isLoggedIn) {
    const banner = $("#login-banner");
    // isLoggedIn: true = hide, false = show, null = hide (unknown, don't alarm)
    if (isLoggedIn === false) {
      banner.classList.remove("hidden");
      $("#login-link").addEventListener("click", (e) => {
        e.preventDefault();
        browser.tabs.create({ url: "https://leetcode.com/accounts/login/" });
        window.close();
      });
    } else {
      banner.classList.add("hidden");
    }
  }

  // --- Entrypoint ---
  async function init() {
    showView("loading");

    try {
      // Get active tab URL
      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      const url = tabs[0]?.url || "";
      const match = url.match(/leetcode\.com\/problems\/([a-z0-9\-]+)/);

      if (match) {
        await showRatingMode(match[1]);
      } else {
        await showSuggestionMode();
      }
    } catch (err) {
      console.error("LeetCode FSRS popup error:", err);
      showView("onboarding");
    }
  }

  // --- Rating Mode ---
  async function showRatingMode(slug) {
    const data = await browser.runtime.sendMessage({
      type: "GET_PROBLEM_DATA",
      slug,
    });

    if (data.error) {
      $("#problem-title").textContent = slug.replace(/-/g, " ");
      showView("rating");
      return;
    }

    setLoginBanner(data.isLoggedIn);

    // Populate UI
    $("#problem-title").textContent = data.title || slug;

    const diffEl = $("#problem-difficulty");
    diffEl.textContent = data.difficulty;
    diffEl.className = "difficulty " + (data.difficulty || "").toLowerCase();

    const tags = (data.topicTags || []).map((t) => t.name).join(", ");
    $("#problem-tags").textContent = tags || "No tags";

    const solvedEl = $("#solved-status");
    if (data.isSolved) {
      solvedEl.textContent = "Solved";
      solvedEl.className = "solved-status solved";
    } else {
      solvedEl.textContent = "Not solved yet";
      solvedEl.className = "solved-status not-solved";
    }

    // Review info
    const infoEl = $("#review-info");
    if (data.hasReviewed) {
      const nextDue = new Date(data.problemCard.card.due);
      infoEl.textContent = `Last rating: ${data.lastRating} | Next due: ${formatRelative(nextDue)}`;
    } else {
      infoEl.textContent = "Not yet reviewed";
    }

    // Button states: 3-5 disabled if not solved
    const isSolved = data.isSolved;
    $$(".btn").forEach((btn) => {
      const num = parseInt(btn.dataset.btn);
      btn.disabled = num >= 3 && !isSolved;
      btn.onclick = () => submitReview(slug, num, isSolved);
    });

    showView("rating");
  }

  async function submitReview(slug, buttonIndex, isSolved) {
    // Disable all buttons during submission
    $$(".btn").forEach((b) => (b.disabled = true));

    const feedbackEl = $("#feedback");
    feedbackEl.classList.remove("hidden", "error");
    feedbackEl.textContent = "Saving...";

    const result = await browser.runtime.sendMessage({
      type: "SUBMIT_REVIEW",
      slug,
      buttonIndex,
    });

    if (result.error) {
      feedbackEl.textContent = "Error: " + result.error;
      feedbackEl.classList.add("error");
      // Re-enable buttons
      $$(".btn").forEach((b) => (b.disabled = false));
      return;
    }

    const nextDue = new Date(result.nextDue);
    feedbackEl.textContent = `Saved! Next due: ${formatRelative(nextDue)}`;

    // Update review info
    $("#review-info").textContent = `Last rating: ${buttonIndex} | Next due: ${formatRelative(nextDue)}`;

    // Re-enable buttons after brief delay, respecting solved constraint
    setTimeout(() => {
      $$(".btn").forEach((b) => {
        const num = parseInt(b.dataset.btn);
        b.disabled = num >= 3 && !isSolved;
      });
    }, 1000);
  }

  // --- Suggestion Mode ---
  async function showSuggestionMode() {
    const [suggestion, stats] = await Promise.all([
      browser.runtime.sendMessage({ type: "GET_SUGGESTION" }),
      browser.runtime.sendMessage({ type: "GET_STATS" }),
    ]);

    if (suggestion?.error || stats?.error || !suggestion || !stats || stats.problemCount === 0) {
      showView("onboarding");
      $("#open-leetcode").addEventListener("click", (e) => {
        e.preventDefault();
        browser.tabs.create({ url: "https://leetcode.com/problemset/" });
        window.close();
      });
      return;
    }

    const content = $("#suggestion-content");
    const pct = Math.round(suggestion.concept.retrievability * 100);

    // Color the bar based on retrievability
    let barColor;
    if (pct < 30) barColor = "#ff4757";
    else if (pct < 60) barColor = "#ffa502";
    else barColor = "#2ed573";

    content.innerHTML = `
      <div class="suggestion-concept">
        Weakest concept: <strong>${escapeHtml(suggestion.concept.name)}</strong>
      </div>
      <div class="retrievability-bar">
        <div class="retrievability-fill" style="width: ${pct}%; background: ${barColor}"></div>
      </div>
      <div class="suggestion-problem">
        <div class="suggestion-title">${escapeHtml(suggestion.problem.title)}</div>
        <div class="suggestion-meta">
          <span class="difficulty ${(suggestion.problem.difficulty || "").toLowerCase()}">${escapeHtml(suggestion.problem.difficulty)}</span>
          ${suggestion.problem.isNew ? " | New problem" : " | Due: " + formatRelative(new Date(suggestion.problem.due))}
        </div>
        <div class="suggestion-reason">${escapeHtml(suggestion.reason)}</div>
        <a href="https://leetcode.com/problems/${encodeURIComponent(suggestion.problem.slug)}/"
           class="open-link" id="open-suggestion">
          Open Problem
        </a>
      </div>
    `;

    // Stats
    $("#stats").textContent = `${stats.problemCount} problems reviewed | ${stats.conceptCount} concepts tracked`;

    // Handle link click
    content.querySelector("#open-suggestion")?.addEventListener("click", (e) => {
      e.preventDefault();
      browser.tabs.create({ url: e.target.href });
      window.close();
    });

    showView("suggestion");
  }

  // --- Helpers ---
  function formatRelative(date) {
    const now = new Date();
    const diffMs = date - now;
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays < -1) return `${Math.abs(diffDays)}d overdue`;
    if (diffDays < 0) return "today";
    if (diffDays === 0) return "today";
    if (diffDays === 1) return "tomorrow";
    return `in ${diffDays}d`;
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str || "";
    return div.innerHTML;
  }

  init();
})();
