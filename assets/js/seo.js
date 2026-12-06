/* =========================================================
   UkAaB — search engine layer
   ---------------------------------------------------------
   Search engines (Google, Bing, DuckDuckGo) have to get the
   tips as real HTML, not as JavaScript-rendered cards. This
   file:
     • builds static markup for every tip  -> #static-tips
     • writes JSON-LD (schema.org)         -> #seo-jsonld
     • keeps the page title/description in step with content
   The live, interactive grid is untouched: these blocks are
   generated once on load and hidden with .sr-only, so they
   are crawlable but don't change the design.
   ========================================================= */
(function () {
  "use strict";

  var ORIGIN = "https://wisdom9116.github.io";
  var BASE = ORIGIN + "/UkAaB/";
  var SITE = "UkAaB";

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function iso(d) {
    if (!d) return "";
    var t = new Date(d);
    return isNaN(t.getTime()) ? "" : t.toISOString();
  }

  function human(d) {
    if (!d) return "";
    var t = new Date(d);
    if (isNaN(t.getTime())) return "";
    return t.toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  }

  /* content.js publishes the live data as window.TIPS / SITE / TIPSTERS */
  function data() {
    if (window.TIPS && window.TIPS.length) {
      return {
        site: window.SITE || {},
        tipsters: window.TIPSTERS || [],
        tips: window.TIPS,
      };
    }
    var c = window.UKAAB_CONTENT;
    if (c && c.tips && c.tips.length) return c;
    return null;
  }

  function tipTitle(t) {
    return t.homeTeam + " v " + t.awayTeam;
  }

  /* ---------- static, crawlable list of tips ---------- */

  function renderStatic(c) {
    var host = document.getElementById("static-tips");
    if (!host) return;
    var page = document.body.getAttribute("data-page");
    if (page === "privacy") {
      host.remove();
      return;
    }
    var tips = (c.tips || []).slice().sort(function (a, b) {
      return new Date(b.kickoff || 0) - new Date(a.kickoff || 0);
    });

    var upcoming = tips.filter(function (t) {
      return t.status === "pending" || t.status === "upcoming";
    });
    var settled = tips.filter(function (t) {
      return t.status !== "pending" && t.status !== "upcoming";
    });

    function item(t) {
      // pending tips must not claim a result
      var state =
        t.status === "won"
          ? "Result: Won."
          : t.status === "lost"
          ? "Result: Lost."
          : t.status === "void" || t.status === "push"
          ? "Result: Void, stake returned."
          : "Awaiting kick-off.";
      var score = t.resultScore ? " Final score " + esc(t.resultScore) + "." : "";
      return (
        "<li>" +
        "<h3>" +
        esc(tipTitle(t)) +
        " — " +
        esc(t.selection) +
        "</h3>" +
        "<p>" +
        esc(t.league) +
        ", kick-off " +
        esc(human(t.kickoff)) +
        ". " +
        esc(t.market) +
        " at decimal odds " +
        esc(t.odds) +
        ", staked " +
        esc(t.stake) +
        "u." +
        (state ? " " + state : "") +
        score +
        " " +
        esc(t.analysis) +
        "</p>" +
        "</li>"
      );
    }

    var html =
      "<h2>Latest football betting tips from UkAaB</h2>" +
      "<p>" +
      "UkAaB (" +
      esc(c.site && c.site.tagline ? c.site.tagline : "football tips") +
      ") publishes free football betting tips before kick-off and settles every one of them " +
      "against the final score. Below is the full record: " +
      tips.length +
      " published tips, " +
      settled.length +
      " settled, " +
      upcoming.length +
      " upcoming." +
      "</p>";

    if (upcoming.length) {
      html +=
        "<h3>Today's and upcoming football tips</h3><ul>" +
        upcoming.map(item).join("") +
        "</ul>";
    }
    if (settled.length) {
      html +=
        "<h3>Previous tips and results</h3><ul>" +
        settled.map(item).join("") +
        "</ul>";
    }
    host.innerHTML = html;
  }

  /* ---------- JSON-LD ---------- */

  function jsonld(c) {
    var tips = c.tips || [];
    var settled = tips.filter(function (t) {
      return t.status === "won" || t.status === "lost";
    });
    var won = settled.filter(function (t) {
      return t.status === "won";
    }).length;

    var graph = [
      {
        "@type": "WebSite",
        "@id": BASE + "#website",
        url: BASE,
        name: SITE,
        alternateName: ["UkAaB Tips", "UKaab tips", "UkAaB football tips"],
        description:
          "Free football betting tips published before kick-off, with a public, fully settled record.",
        inLanguage: "en",
        publisher: { "@id": BASE + "#org" },
      },
      {
        "@type": "Organization",
        "@id": BASE + "#org",
        name: SITE,
        url: BASE,
        logo: {
          "@type": "ImageObject",
          url: BASE + "assets/img/profile-512.png",
          width: 512,
          height: 512,
        },
        sameAs: ["https://t.me/ukaabtips"],
      },
      {
        "@type": "WebPage",
        "@id": BASE + "#page",
        url: BASE,
        name: "UkAaB — Free Football Betting Tips, Results & Track Record",
        isPartOf: { "@id": BASE + "#website" },
        about: { "@id": BASE + "#org" },
        primaryImageOfPage: BASE + "assets/img/og-ukaab.png",
        inLanguage: "en",
        dateModified: new Date().toISOString(),
      },
    ];

    if (settled.length) {
      graph.push({
        "@type": "Dataset",
        "@id": BASE + "#record",
        name: "UkAaB published football tip record",
        description:
          "Every tip published by UkAaB with market, odds, stake, kick-off and final result used to compute hit rate and ROI.",
        url: BASE + "results.html",
        creator: { "@id": BASE + "#org" },
        license: BASE + "privacy.html",
        variableMeasured: ["Hit rate", "Profit in units", "ROI"],
        size: settled.length + " settled tips",
      });
    }

    // FAQ / HowTo style Q&A gives search engines clean sentences to quote
    graph.push({
      "@type": "FAQPage",
      "@id": BASE + "#faq",
      mainEntity: [
        {
          "@type": "Question",
          name: "What are UkAaB tips?",
          acceptedAnswer: {
            "@type": "Answer",
            text:
              "UkAaB publishes free football betting tips before kick-off. Every tip lists the competition, the market, decimal odds, the stake in units and the reasoning, and is settled against the real final score.",
          },
        },
        {
          "@type": "Question",
          name: "Are UkAaB tips free?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Yes. Every tip is free, there is no sign-up and no paid Telegram group.",
          },
        },
        {
          "@type": "Question",
          name: "How is the UkAaB record calculated?",
          acceptedAnswer: {
            "@type": "Answer",
            text:
              "Profit is stake × (odds − 1) for winners and −stake for losers. Hit rate and ROI are recalculated from the full tip history on every page load: " +
              settled.length +
              " settled tips, " +
              won +
              " won.",
          },
        },
        {
          "@type": "Question",
          name: "Is there an app?",
          acceptedAnswer: {
            "@type": "Answer",
            text:
              "Yes. UkAaB is installable as an app on Android (APK download) and on iPhone through Safari's Add to Home Screen, and it works offline.",
          },
        },
      ],
    });

    var el = document.getElementById("seo-jsonld");
    if (!el) return;
    el.textContent = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }, null, 1);
  }

  /* ---------- titles / descriptions per page ---------- */

  function tuneHead(c) {
    var page = document.body.getAttribute("data-page");
    if (page === "results" || page === "leaderboard") {
      var t = document.querySelector("title");
      if (t && !/record|ROI/i.test(t.textContent)) {
        t.textContent =
          t.textContent.replace(/ — UkAaB$/, "") +
          " — UkAaB football tips record";
      }
    }
  }

  function run() {
    var c = data();
    if (!c) return;
    try {
      renderStatic(c);
      jsonld(c);
      tuneHead(c);
    } catch (e) {
      if (window.console) console.warn("seo layer:", e);
    }
  }

  /* wait for data/content.json, fall back to the bundled tips.js copy */
  function start() {
    var ready = window.__contentReady;
    if (ready && typeof ready.then === "function") {
      ready.then(run, run);
    } else {
      run();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
