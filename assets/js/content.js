/* =========================================================
   UkAaB — content loader
   data/tips.js is loaded first as a safety net (it also makes
   the site work when opened straight from disk). This script
   then pulls data/content.json — the file the admin panel
   writes — and replaces those globals. app.js only renders
   after this finishes, so visitors always see the published
   version, never the fallback.
   ========================================================= */
(function () {
  "use strict";

  var finished = false;

  function applyContent(content) {
    if (!content || typeof content !== "object") return;
    window.SITE = content.site || window.SITE || {};
    window.MARKETS = content.markets || window.MARKETS || [];
    window.TIPSTERS = content.tipsters || window.TIPSTERS || [];
    window.TIPS = content.tips || window.TIPS || [];
  }

  function boot() {
    if (typeof fetch !== "function" || location.protocol === "file:") {
      finished = true;
      return Promise.resolve();
    }
    try {
      return fetch("data/content.json", { cache: "no-store" })
        .then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.json();
        })
        .then(applyContent)
        .catch(function () {
          /* keep the data/tips.js fallback */
        })
        .then(function () {
          finished = true;
        });
    } catch (err) {
      finished = true;
      return Promise.resolve();
    }
  }

  window.__contentReady = boot();
  window.__contentFinished = function () {
    return finished;
  };
})();
