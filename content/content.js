// Content script - injected on LeetCode problem pages
// Detects problem slug, shows a floating rating bar, handles SPA navigation

(function () {
  "use strict";

  const BAR_ID = "lcfsrs-bar";
  let currentSlug = null;
  let solvedCheckInterval = null;

  // --- Slug Extraction ---
  function getSlugFromUrl() {
    const match = window.location.pathname.match(/\/problems\/([a-z0-9\-]+)/);
    return match ? match[1] : null;
  }

  // --- Rating Bar ---
  function createRatingBar(data) {
    removeRatingBar();

    const bar = document.createElement("div");
    bar.id = BAR_ID;

    // If confirmed not logged in, show a login prompt instead of buttons
    if (data.isLoggedIn === false) {
      bar.innerHTML = `
        <div class="lcfsrs-inner">
          <span class="lcfsrs-title">FSRS</span>
          <span class="lcfsrs-login-msg">
            Log in to LeetCode to track progress
            <a class="lcfsrs-login-link" href="https://leetcode.com/accounts/login/">Log in</a>
          </span>
        </div>
      `;
      document.body.appendChild(bar);
      bar.querySelector(".lcfsrs-login-link").addEventListener("click", (e) => {
        e.preventDefault();
        window.location.href = "https://leetcode.com/accounts/login/";
      });
      return;
    }

    const buttons = [
      { num: 1, label: "Couldn't", color: "#ff4757" },
      { num: 2, label: "Direction", color: "#ff6348" },
      { num: 3, label: "Barely", color: "#ffa502" },
      { num: 4, label: "Could", color: "#2ed573" },
      { num: 5, label: "Easily", color: "#1e90ff" },
    ];

    const buttonsHtml = buttons
      .map((b) => {
        const disabled = b.num >= 3 && !data.isSolved ? "disabled" : "";
        return `<button class="lcfsrs-btn" data-btn="${b.num}" ${disabled}
                  style="background:${b.color}">
                  <span class="lcfsrs-num">${b.num}</span>
                  <span class="lcfsrs-label">${b.label}</span>
                </button>`;
      })
      .join("");

    bar.innerHTML = `
      <div class="lcfsrs-inner">
        <span class="lcfsrs-title">FSRS</span>
        ${buttonsHtml}
        <span class="lcfsrs-feedback"></span>
      </div>
    `;

    document.body.appendChild(bar);

    // Button click handlers
    bar.querySelectorAll(".lcfsrs-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const num = parseInt(btn.dataset.btn);
        handleRating(num);
      });
    });

    // Start checking for solved status if not solved
    if (!data.isSolved) {
      startSolvedCheck();
    }
  }

  function removeRatingBar() {
    const existing = document.getElementById(BAR_ID);
    if (existing) existing.remove();
    stopSolvedCheck();
  }

  function setFeedback(text, isError) {
    const fb = document.querySelector(".lcfsrs-feedback");
    if (fb) {
      fb.textContent = text;
      fb.style.color = isError ? "#ff4757" : "#2ed573";
    }
  }

  function setButtonsDisabled(disabled) {
    document.querySelectorAll(".lcfsrs-btn").forEach((btn) => {
      btn.disabled = disabled;
    });
  }

  // --- Rating Handler ---
  async function handleRating(buttonIndex) {
    if (!currentSlug) return;

    setButtonsDisabled(true);
    setFeedback("Saving...", false);

    try {
      const result = await browser.runtime.sendMessage({
        type: "SUBMIT_REVIEW",
        slug: currentSlug,
        buttonIndex,
      });

      if (result.error) {
        setFeedback("Error: " + result.error, true);
        setButtonsDisabled(false);
        return;
      }

      const nextDue = new Date(result.nextDue);
      const diffDays = Math.round((nextDue - new Date()) / (1000 * 60 * 60 * 24));
      let dueText;
      if (diffDays <= 0) dueText = "today";
      else if (diffDays === 1) dueText = "tomorrow";
      else dueText = `in ${diffDays}d`;

      setFeedback(`Saved! Next: ${dueText}`, false);

      setTimeout(() => {
        setButtonsDisabled(false);
        setFeedback("", false);
      }, 2000);
    } catch (err) {
      setFeedback("Error saving", true);
      setButtonsDisabled(false);
    }
  }

  // --- Solved Status Polling ---
  function startSolvedCheck() {
    stopSolvedCheck();
    solvedCheckInterval = setInterval(async () => {
      if (!currentSlug) return;
      try {
        const result = await browser.runtime.sendMessage({
          type: "CHECK_SOLVED",
          slug: currentSlug,
        });
        if (result.isSolved) {
          // Enable buttons 3-5
          document.querySelectorAll(".lcfsrs-btn").forEach((btn) => {
            btn.disabled = false;
          });
          stopSolvedCheck();
        }
      } catch {
        // Ignore errors in polling
      }
    }, 15000); // Check every 15 seconds
  }

  function stopSolvedCheck() {
    if (solvedCheckInterval) {
      clearInterval(solvedCheckInterval);
      solvedCheckInterval = null;
    }
  }

  // --- SPA Navigation Detection ---
  function checkAndInject() {
    const slug = getSlugFromUrl();
    if (slug === currentSlug) return;

    currentSlug = slug;
    if (!slug) {
      removeRatingBar();
      return;
    }

    browser.runtime
      .sendMessage({ type: "GET_PROBLEM_DATA", slug })
      .then((data) => {
        if (!data.error) {
          createRatingBar(data);
        }
      })
      .catch(() => {});
  }

  // Check on load and poll for SPA navigation
  checkAndInject();
  setInterval(checkAndInject, 2000);
  window.addEventListener("popstate", checkAndInject);
})();
