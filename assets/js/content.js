/* =========================================================
   UkAaB — content loader
   Loads data/content.json (the file the admin panel writes)
   before app.js runs. If the fetch fails — for example when
   the page is opened straight from disk with file:// — it
   falls back to data/tips.js so the site never breaks.
   ========================================================= */
(function () {
  "use strict";

  function applyContent(content) {
    window.SITE = content.site || {};
    window.MARKETS = content.markets || [];
    window.TIPSTERS = content.tipsters || [];
    window.TIPS = content.tips || [];
  }

  function loadFallback() {
    return new Promise(function (resolve) {
      if (window.TIPS && window.TIPS.length) return resolve();
      var s = document.createElement("script");
      s.src = "data/tips.js";
      s.onload = resolve;
      s.onerror = resolve;
      document.head.appendChild(s);
    });
  }

  function boot() {
    if (typeof window.DEMO_CONTENT !== "undefined") {
      applyContent(window.DEMO_CONTENT);
      return Promise.resolve();
    }
    if (typeof fetch !== "function") return loadFallback();
    try {
      return fetch("data/content.json", { cache: "no-store" })
        .then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.json();
        })
        .then(applyContent)
        .catch(loadFallback);
    } catch (err) {
      return loadFallback();
    }
  }

  // exposed so pages that need to react can await it
  window.__contentReady = boot();
})();
