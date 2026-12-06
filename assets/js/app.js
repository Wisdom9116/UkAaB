/* =========================================================
   UkAaB — app.js
   Renders every page from window.TIPS / window.TIPSTERS.
   You normally never need to edit this file.
   ========================================================= */
(function () {
  "use strict";

  let SITE = {};
  let TIPS = [];
  let TIPSTERS = [];
  let MARKETS = [];
  let tips = [];
  let settledTips = [];
  let pendingTips = [];
  let globalStats = null;

  function loadContent() {
    SITE = window.SITE || { brand: "UkAaB" };
    TIPS = (window.TIPS || []).slice();
    TIPSTERS = window.TIPSTERS || [];
    MARKETS = window.MARKETS || [];
    tips = TIPS.map(function (tip, i) {
      const author = tipsterByHandle(tip.tipster);
      const stake = num(tip.stake);
      const odds = num(tip.odds);
      const status = tip.status || "pending";
      let profit = 0;
      if (status === "won") profit = stake * (odds - 1);
      else if (status === "lost") profit = -stake;
      return Object.assign({}, tip, {
        _id: i,
        author: author,
        stake: stake,
        odds: odds,
        status: status,
        profit: profit,
        kickoffDate: kickoffDate(tip.kickoff),
      });
    });
    settledTips = tips.filter(
      (t) => t.status === "won" || t.status === "lost"
    );
    pendingTips = tips.filter((t) => t.status === "pending");
    globalStats = statsFor(settledTips);
  }

  /* ---------------- helpers ---------------- */

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const esc = (v) =>
    String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const num = (v) => {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  const oddsFmt = (v) => num(v).toFixed(2);

  /* Kick-offs are stored as plain "YYYY-MM-DDTHH:MM" strings and shown
     exactly as written, so the schedule never shifts between visitors. */
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function parseKickoff(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(iso || ""));
    if (!m) return null;
    const d = new Date(
      Number(m[1]),
      Number(m[2]) - 1,
      Number(m[3]),
      Number(m[4] || 0),
      Number(m[5] || 0)
    );
    return isNaN(d) ? null : d;
  }

  const kickoffDate = (iso) => parseKickoff(iso) || new Date(0);

  const dateFmt = (iso) => {
    const d = parseKickoff(iso);
    if (!d) return "TBC";
    return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  };

  const timeFmt = (iso) => {
    const d = parseKickoff(iso);
    if (!d) return "";
    return `${String(d.getHours()).padStart(2, "0")}:${String(
      d.getMinutes()
    ).padStart(2, "0")}`;
  };

  const relative = (iso) => {
    const d = parseKickoff(iso);
    if (!d) return "";
    const diff = d.getTime() - Date.now();
    const abs = Math.abs(diff);
    const mins = Math.round(abs / 60000);
    const unit = (n, s) => `${n} ${s}${n === 1 ? "" : "s"}`;
    let text;
    if (mins < 60) text = unit(Math.max(1, mins), "min");
    else if (mins < 1440) text = unit(Math.round(mins / 60), "hour");
    else text = unit(Math.round(mins / 1440), "day");
    return diff >= 0 ? `in ${text}` : `${text} ago`;
  };

  const signed = (v, digits) => {
    const n = num(v);
    const d = digits == null ? 1 : digits;
    return `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(d)}`;
  };

  const telegramHandle = (url) => {
    const m = /t\.me\/(?:joinchat\/)?([A-Za-z0-9_+\-]+)/.exec(String(url || ""));
    return m ? "@" + m[1] : "";
  };

  const tipsterByHandle = (handle) =>
    TIPSTERS.find((t) => t.handle === handle) || {
      handle: handle || "unknown",
      name: handle || "Unknown",
      avatar: "⚽",
      bio: "",
      role: "",
    };

  /* ordering helpers */
  const byKickoffAsc = (a, b) => a.kickoffDate - b.kickoffDate;
  const byKickoffDesc = (a, b) => b.kickoffDate - a.kickoffDate;


  function statsFor(list) {
    let staked = 0;
    let profit = 0;
    let won = 0;
    let lost = 0;
    let pending = 0;
    let voided = 0;
    let oddsSum = 0;
    list.forEach((t) => {
      oddsSum += t.odds;
      if (t.status === "pending") {
        pending += 1;
        return;
      }
      if (t.status === "void") {
        voided += 1;
        return;
      }
      staked += t.stake;
      profit += t.profit;
      if (t.status === "won") won += 1;
      if (t.status === "lost") lost += 1;
    });
    const settled = won + lost;
    return {
      total: list.length,
      won,
      lost,
      voided,
      pending,
      settled,
      staked,
      profit,
      roi: staked > 0 ? (profit / staked) * 100 : 0,
      hitRate: settled > 0 ? (won / settled) * 100 : 0,
      avgOdds: list.length ? oddsSum / list.length : 0,
      longest: list.reduce((m, t) => (+t.odds > +m ? t.odds : m), 0),
    };
  }


  /* ---------------- shared partials ---------------- */

  const NAV = [
    { href: "index.html", label: "Home", key: "home" },
    { href: "tips.html", label: "Tips", key: "tips" },
    { href: "results.html", label: "Results", key: "results" },
    { href: "leaderboard.html", label: "Leaderboard", key: "leaderboard" },
    { href: "about.html", label: "About", key: "about" },
  ];

  function mountShell() {
    const page = document.body.getAttribute("data-page") || "home";
    const navLinks = NAV.map(
      (l) =>
        `<a href="${l.href}"${
          l.key === page ? ' aria-current="page"' : ""
        }>${esc(l.label)}</a>`
    ).join("");

    const header = `
      <a class="skip-link" href="#main">Skip to content</a>
      <header class="site-header">
        <div class="header-inner">
          <a class="brand" href="index.html" aria-label="${esc(
            SITE.brand
          )} home">
            <span class="brand-mark" aria-hidden="true">⚽</span>
            <span>
              <span class="brand-name">${esc(SITE.brand)}</span>
              <span class="brand-tag">${esc(SITE.tagline || "Football tips")}</span>
            </span>
          </a>
          <button class="nav-toggle" id="navToggle" aria-expanded="false" aria-controls="siteNav" aria-label="Toggle menu">
            <span></span>
          </button>
          <nav class="site-nav" id="siteNav" aria-label="Main">${navLinks}</nav>
          <a class="btn btn-primary btn-sm header-cta" href="${
            SITE.telegram ? esc(SITE.telegram) : "tips.html"
          }"${SITE.telegram ? ' target="_blank" rel="noopener"' : ""}>${
            SITE.telegram ? "Join Telegram" : "Today's tips"
          }</a>
        </div>
      </header>`;

    const headerHost = $("#site-header");
    if (headerHost) headerHost.innerHTML = header;

    const toggle = $("#navToggle");
    const nav = $("#siteNav");
    if (toggle && nav) {
      toggle.addEventListener("click", () => {
        const open = nav.classList.toggle("open");
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }

    const footerHost = $("#site-footer");
    if (footerHost) {
      const year = new Date().getFullYear();
      footerHost.innerHTML = `
        <footer class="site-footer">
          <div class="footer-grid">
            <div class="footer-about">
              <a class="brand" href="index.html">
                <span class="brand-mark" aria-hidden="true">⚽</span>
                <span>
                  <span class="brand-name">${esc(SITE.brand)}</span>
                  <span class="brand-tag">${esc(SITE.tagline || "Football tips")}</span>
                </span>
              </a>
              <p>${esc(
                SITE.heroNote ||
                  "Football betting tips published before kick-off and settled against the final score."
              )}</p>
            </div>
            <div>
              <h4>Site</h4>
              <ul>
                <li><a href="index.html">Home</a></li>
                <li><a href="tips.html">All tips</a></li>
                <li><a href="results.html">Results</a></li>
                <li><a href="leaderboard.html">Leaderboard</a></li>
                <li><a href="tips/">Fixture pages</a></li>
                <li><a href="ukaab-tips.html">UkAaB tips</a></li>
                <li><a href="about.html">About</a></li>
                <li><a href="privacy.html">Privacy</a></li>
                <li><a href="downloads/ukaab-latest.apk" download>Android app</a></li>
              </ul>
            </div>
            <div>
              <h4>Leagues</h4>
              <ul>
                <li><a href="tips.html?league=${encodeURIComponent(
                  "Premier League"
                )}">Premier League</a></li>
                <li><a href="tips.html?league=${encodeURIComponent(
                  "Champions League"
                )}">Champions League</a></li>
                <li><a href="tips.html?league=${encodeURIComponent(
                  "La Liga"
                )}">La Liga</a></li>
                <li><a href="tips.html?league=${encodeURIComponent(
                  "Serie A"
                )}">Serie A</a></li>
              </ul>
            </div>
            <div>
              <h4>Flat-track record</h4>
              <ul>
                <li>Settled: ${globalStats.settled}</li>
                <li>Hit rate: ${globalStats.hitRate.toFixed(0)}%</li>
                <li>ROI: ${signed(globalStats.roi)}%</li>
                <li>Profit: ${signed(globalStats.profit, 2)}u</li>
              </ul>
            </div>
          </div>
          <div class="footer-bottom">
            <span>© ${year} ${esc(
        SITE.brand
      )}. Football tips are opinions, not financial advice.${
        SITE.telegram
          ? ` · <a href="${esc(
              SITE.telegram
            )}" target="_blank" rel="noopener" style="color:#8ef5bd;font-weight:600">Telegram ${esc(
              telegramHandle(SITE.telegram)
            )}</a>`
          : ""
      }</span>
            <span class="responsible">🔞 18+ · Bet responsibly</span>
          </div>
        </footer>`;
    }
  }

  /* ---------------- components ---------------- */

  function statusPill(status) {
    const label =
      status === "won"
        ? "Won"
        : status === "lost"
        ? "Lost"
        : status === "void"
        ? "Void"
        : "Upcoming";
    return `<span class="status-pill ${esc(status)}">${label}</span>`;
  }

  function confBars(level) {
    const n = Math.round(num(level) || 0);
    return `<span class="confidence" aria-label="Confidence ${n} of 5">${[1, 2, 3, 4, 5]
      .map((i) => `<i class="${i <= n ? "on" : ""}"></i>`)
      .join("")}</span>`;
  }

  /* The static page for a fixture (built by scripts/build-fixture-pages.py) */
  function fixtureSlug(tip) {
    return String(tip.homeTeam + " v " + tip.awayTeam)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  function fixtureHref(tip) {
    const depth = (location.pathname.match(/\//g) || []).length; // 2 = /UkAaB/
    const prefix = depth > 2 ? "../" : "";
    return prefix + "tips/" + fixtureSlug(tip) + "/";
  }

  function tipCard(tip) {
    const score = tip.resultScore
      ? `<span class="score-badge">${esc(tip.resultScore)}</span>`
      : "";
    return `
      <article class="tip-card" data-id="${tip._id}">
        <div class="tip-top">
          <span class="league-tag">${esc(tip.league)}</span>
          <span>${esc(dateFmt(tip.kickoff))} · ${esc(timeFmt(tip.kickoff))}</span>
          ${statusPill(tip.status)}
        </div>

        <h3 class="fixture">
          <a class="fixture-link" href="${fixtureHref(tip)}">
            <span>${esc(tip.homeTeam)}</span>
            <span class="v">v</span>
            <span>${esc(tip.awayTeam)}</span>
          </a>
          ${score}
        </h3>

        <p class="pick-line">
          <span class="market">${esc(tip.market)}</span>
          <strong>${esc(tip.selection)}</strong>
        </p>

        ${tip.analysis ? `<p class="tip-note">${esc(tip.analysis)}</p>` : ""}

        <div class="tip-metrics">
          <div class="metric">
            <div class="k">Odds</div>
            <div class="v">${oddsFmt(tip.odds)}</div>
          </div>
          <div class="metric">
            <div class="k">Stake</div>
            <div class="v">${num(tip.stake).toFixed(1)}u</div>
          </div>
          <div class="metric">
            <div class="k">Confidence</div>
            <div class="v" style="padding-top:4px">${confBars(tip.confidence)}</div>
          </div>
        </div>

        <div class="tip-foot">
          <span class="author">
            <span class="avatar" aria-hidden="true">${esc(tip.author.avatar)}</span>
            <span>
              <span class="name">${esc(tip.author.name)}</span>
              <span class="handle">@${esc(tip.author.handle)}</span>
            </span>
          </span>
          <span class="right">
            <span>${esc(relative(tip.kickoff))}</span>
            <button class="btn btn-ghost btn-sm copy-btn" data-copy="${esc(
              `${tip.homeTeam} v ${tip.awayTeam} — ${tip.selection} @ ${oddsFmt(
                tip.odds
              )} (${tip.market}, ${num(tip.stake).toFixed(1)}u)`
            )}" title="Copy this pick">Copy</button>
          </span>
        </div>
      </article>`;
  }

  function statTile(label, value, hint, tone) {
    return `
      <div class="stat">
        <div class="label">${esc(label)}</div>
        <div class="value ${tone ? "tone-" + tone : ""}">${value}</div>
        ${hint ? `<div class="hint">${esc(hint)}</div>` : ""}
      </div>`;
  }

  function toast(msg) {
    let el = $("#toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.style.cssText =
        "position:fixed;left:50%;bottom:26px;transform:translate(-50%,20px);z-index:200;background:#0f2b1d;border:1px solid rgba(61,220,132,.45);color:#a7f3c4;padding:11px 18px;border-radius:12px;font-size:13px;font-weight:600;box-shadow:0 20px 40px -20px #000;opacity:0;transition:.25s;pointer-events:none";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    requestAnimationFrame(() => {
      el.style.opacity = "1";
      el.style.transform = "translate(-50%,0)";
    });
    clearTimeout(el._t);
    el._t = setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translate(-50%,20px)";
    }, 1900);
  }

  function wireCopy() {
    document.addEventListener("click", (e) => {
      const btn = e.target.closest(".copy-btn");
      if (!btn) return;
      const text = btn.getAttribute("data-copy") || "";
      const done = () => toast("Pick copied — good luck 🤞");
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => fallback(text, done));
      } else {
        fallback(text, done);
      }
    });
  }

  function fallback(text, done) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      done();
    } catch (err) {
      toast("Copy failed — select the text manually");
    }
    document.body.removeChild(ta);
  }

  /* ---------------- home ---------------- */

  function renderHome() {
    const heroHost = $("#hero-card");
    if (heroHost) {
      const next = pendingTips.slice().sort(byKickoffAsc).slice(0, 3);
      heroHost.innerHTML = `
        <div class="hero-card-head">
          <h2>Next kick-offs</h2>
          <span class="pill-note"><span style="width:6px;height:6px;border-radius:50%;background:#3ddc84"></span>${next.length} live</span>
        </div>
        ${
          next.length
            ? next
                .map(
                  (t) => `
          <div class="mini-tip">
            <div class="meta">
              <span>${esc(t.league)}</span>
              <span>${esc(dateFmt(t.kickoff))} · ${esc(timeFmt(t.kickoff))}</span>
            </div>
            <div class="fixture" style="font-size:14px;margin-top:4px">${esc(
              t.homeTeam
            )} <span class="v">v</span> ${esc(t.awayTeam)}</div>
            <div class="pick" style="display:flex;gap:8px;justify-content:space-between">
              <span>${esc(t.selection)}</span>
              <span style="color:#c3cddc;font-weight:700">${oddsFmt(t.odds)}</span>
            </div>
          </div>`
                )
                .join("")
            : `<p class="small muted" style="padding:14px 0">New tips drop soon.</p>`
        }
        <div class="hero-card-foot">
          <span>Every pick, every stake, on the record.</span>
          <a href="tips.html">See all →</a>
        </div>`;
    }

    const statsHost = $("#home-stats");
    if (statsHost) {
      const g = statsFor(tips);
      statsHost.innerHTML = [
        statTile("Tips published", String(g.total), `${g.pending} upcoming`),
        statTile("Settled", String(globalStats.settled), `${globalStats.won}W · ${globalStats.lost}L`),
        statTile(
          "Hit rate",
          `${globalStats.hitRate.toFixed(0)}%`,
          "of settled bets",
          globalStats.hitRate >= 50 ? "good" : ""
        ),
        statTile(
          "Profit / loss",
          `${signed(globalStats.profit, 2)}u`,
          "1u = 1% bankroll",
          globalStats.profit >= 0 ? "good" : "bad"
        ),
        statTile(
          "ROI",
          `${signed(globalStats.roi)}%`,
          `on ${globalStats.staked.toFixed(1)}u staked`,
          globalStats.roi >= 0 ? "good" : "bad"
        ),
      ].join("");
    }

    const latestHost = $("#latest-tips");
    if (latestHost) {
      const list = pendingTips.slice().sort(byKickoffAsc).slice(0, 6);
      const fallbackList = tips.slice().sort(byKickoffDesc).slice(0, 6);
      latestHost.innerHTML = (list.length ? list : fallbackList)
        .map(tipCard)
        .join("");
    }

    const recentHost = $("#recent-results");
    if (recentHost) {
      recentHost.innerHTML = settledTips
        .slice()
        .sort(byKickoffDesc)
        .slice(0, 5)
        .map(resultRow)
        .join("");
    }

    const boardHost = $("#home-board");
    if (boardHost) {
      const rows = leaderboardRows().slice(0, 5);
      boardHost.innerHTML = boardTable(rows, true);
    }
  }

  /* ---------------- tips page ---------------- */

  function renderTipsPage() {
    const grid = $("#tips-grid");
    if (!grid) return;

    const params = new URLSearchParams(location.search);
    const state = {
      q: params.get("q") || "",
      league: params.get("league") || "all",
      market: params.get("market") || "all",
      status: params.get("status") || "all",
      sort: params.get("sort") || "kickoff",
    };

    const leagueSel = $("#f-league");
    const marketSel = $("#f-market");
    const search = $("#f-q");
    const sortSel = $("#f-sort");
    const count = $("#result-count");

    const leagues = Array.from(new Set(tips.map((t) => t.league))).sort();
    if (leagueSel) {
      leagueSel.innerHTML =
        `<option value="all">All competitions</option>` +
        leagues
          .map(
            (l) =>
              `<option value="${esc(l)}"${
                l === state.league ? " selected" : ""
              }>${esc(l)}</option>`
          )
          .join("");
    }
    if (marketSel) {
      const used = Array.from(new Set(tips.map((t) => t.market))).sort();
      marketSel.innerHTML =
        `<option value="all">All markets</option>` +
        used
          .map(
            (m) =>
              `<option value="${esc(m)}"${
                m === state.market ? " selected" : ""
              }>${esc(m)}</option>`
          )
          .join("");
    }
    if (search) search.value = state.q;
    if (sortSel) sortSel.value = state.sort;

    $$(".chip[data-status]").forEach((chip) => {
      chip.setAttribute(
        "aria-pressed",
        chip.getAttribute("data-status") === state.status ? "true" : "false"
      );
    });

    function apply() {
      let list = tips.slice();

      if (state.status === "upcoming") list = list.filter((t) => t.status === "pending");
      else if (state.status === "settled")
        list = list.filter((t) => t.status === "won" || t.status === "lost");
      else if (state.status !== "all")
        list = list.filter((t) => t.status === state.status);

      if (state.league !== "all") list = list.filter((t) => t.league === state.league);
      if (state.market !== "all") list = list.filter((t) => t.market === state.market);

      if (state.q) {
        const q = state.q.toLowerCase();
        list = list.filter((t) =>
          [t.homeTeam, t.awayTeam, t.selection, t.league, t.analysis, t.author.name]
            .join(" ")
            .toLowerCase()
            .includes(q)
        );
      }

      switch (state.sort) {
        case "kickoff_desc":
          list.sort(byKickoffDesc);
          break;
        case "odds":
          list.sort((a, b) => b.odds - a.odds);
          break;
        case "confidence":
          list.sort((a, b) => b.confidence - a.confidence || a.kickoffDate - b.kickoffDate);
          break;
        default:
          list.sort(byKickoffAsc);
      }

      if (count) {
        count.textContent = `${list.length} tip${list.length === 1 ? "" : "s"}`;
      }

      grid.innerHTML = list.length
        ? list.map(tipCard).join("")
        : `<div class="empty" style="grid-column:1/-1">
             <div class="big">🥅</div>
             <p>No tips match these filters yet.</p>
             <button class="btn btn-ghost btn-sm mt-4" id="reset-filters">Reset filters</button>
           </div>`;

      const reset = $("#reset-filters");
      if (reset) {
        reset.addEventListener("click", () => {
          state.q = "";
          state.league = "all";
          state.market = "all";
          state.status = "all";
          state.sort = "kickoff";
          if (search) search.value = "";
          if (leagueSel) leagueSel.value = "all";
          if (marketSel) marketSel.value = "all";
          if (sortSel) sortSel.value = "kickoff";
          $$(".chip[data-status]").forEach((c) =>
            c.setAttribute(
              "aria-pressed",
              c.getAttribute("data-status") === "all" ? "true" : "false"
            )
          );
          sync();
          apply();
        });
      }

      sync();
    }

    function sync() {
      const p = new URLSearchParams();
      if (state.q) p.set("q", state.q);
      if (state.league !== "all") p.set("league", state.league);
      if (state.market !== "all") p.set("market", state.market);
      if (state.status !== "all") p.set("status", state.status);
      if (state.sort !== "kickoff") p.set("sort", state.sort);
      const qs = p.toString();
      history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
    }

    let t;
    if (search) {
      search.addEventListener("input", () => {
        state.q = search.value.trim();
        clearTimeout(t);
        t = setTimeout(apply, 140);
      });
    }
    if (leagueSel) leagueSel.addEventListener("change", () => {
      state.league = leagueSel.value;
      apply();
    });
    if (marketSel) marketSel.addEventListener("change", () => {
      state.market = marketSel.value;
      apply();
    });
    if (sortSel) sortSel.addEventListener("change", () => {
      state.sort = sortSel.value;
      apply();
    });
    $$(".chip[data-status]").forEach((chip) => {
      chip.addEventListener("click", () => {
        state.status = chip.getAttribute("data-status");
        $$(".chip[data-status]").forEach((c) =>
          c.setAttribute("aria-pressed", c === chip ? "true" : "false")
        );
        apply();
      });
    });

    apply();
  }

  /* ---------------- results page ---------------- */

  function resultRow(tip) {
    const delta =
      tip.status === "won"
        ? tip.stake * (tip.odds - 1)
        : tip.status === "lost"
        ? -tip.stake
        : 0;
    const icon = tip.status === "won" ? "✓" : tip.status === "lost" ? "✕" : "–";
    return `
      <div class="result-row">
        <span class="result-icon ${esc(tip.status)}" aria-hidden="true">${icon}</span>
        <span class="result-main">
          <span class="fx">${esc(tip.homeTeam)} v ${esc(tip.awayTeam)}${
      tip.resultScore ? `<span class="score-badge">${esc(tip.resultScore)}</span>` : ""
    }</span>
          <span class="sub">${esc(tip.selection)} @ ${oddsFmt(tip.odds)} · ${esc(
      tip.author.name
    )} · ${esc(tip.league)}</span>
        </span>
        <span class="result-side">
          <span class="pl ${delta >= 0 ? "pos" : "neg"}">${signed(delta, 2)}u</span>
          <span class="when">${esc(dateFmt(tip.kickoff))}</span>
        </span>
      </div>`;
  }

  function renderResultsPage() {
    const statsHost = $("#results-stats");
    if (!statsHost) return;

    statsHost.innerHTML = [
      statTile("Settled tips", String(globalStats.settled), "won + lost"),
      statTile("Won", String(globalStats.won), null, "good"),
      statTile("Lost", String(globalStats.lost), null, "bad"),
      statTile("Hit rate", `${globalStats.hitRate.toFixed(0)}%`, "strike rate"),
      statTile(
        "Profit / loss",
        `${signed(globalStats.profit, 2)}u`,
        "flat 1u = 1%",
        globalStats.profit >= 0 ? "good" : "bad"
      ),
      statTile(
        "ROI",
        `${signed(globalStats.roi)}%`,
        `${globalStats.staked.toFixed(1)}u staked`,
        globalStats.roi >= 0 ? "good" : "bad"
      ),
    ].join("");

    const curveHost = $("#profit-curve");
    if (curveHost) {
      const ordered = settledTips.slice().sort(byKickoffAsc);
      let running = 0;
      const points = ordered.map((t) => {
        running += t.profit;
        return { tip: t, value: running };
      });
      const finalValue = running;
      const label = $("#curve-total");
      if (label) {
        label.textContent = `${signed(finalValue, 2)}u`;
        label.className = `big ${finalValue >= 0 ? "pos" : "neg"}`;
      }
      curveHost.innerHTML = profitCurve(points.map((p) => ({ x: p.tip, y: p.value })), finalValue);
    }

    const listHost = $("#results-list");
    if (listHost) {
      const order = settledTips.slice().sort(byKickoffDesc);
      listHost.innerHTML = order.length
        ? order.map(resultRow).join("")
        : `<div class="empty"><div class="big">⏳</div><p>No settled results yet.</p></div>`;
    }
  }

  function profitCurve(points, finalValue) {
    if (!points.length) {
      return `<p class="small muted">No settled tips yet.</p>`;
    }
    const W = 720;
    const H = 200;
    const pad = 18;
    const values = points.map((p) => p.y).concat([0]);
    const max = Math.max.apply(null, values);
    const min = Math.min.apply(null, values);
    const span = max - min || 1;
    const stepX = points.length > 1 ? (W - pad * 2) / (points.length - 1) : 0;
    const scaleY = (v) => pad + (H - pad * 2) * (1 - (v - min) / span);
    const coords = points.map((p, i) => [pad + i * stepX, scaleY(p.y)]);
    const line = coords
      .map((c, i) => `${i === 0 ? "M" : "L"}${c[0].toFixed(1)},${c[1].toFixed(1)}`)
      .join(" ");
    const area = `${line} L${coords[coords.length - 1][0].toFixed(1)},${
      H - pad
    } L${pad},${H - pad} Z`;
    const zeroY = scaleY(0);
    const up = finalValue >= 0;
    const stroke = up ? "#3ddc84" : "#fb7185";
    const fillId = "curveFill" + Math.random().toString(36).slice(2, 7);

    return `
      <svg class="curve-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Running profit curve">
        <defs>
          <linearGradient id="${fillId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${stroke}" stop-opacity="0.38"/>
            <stop offset="100%" stop-color="${stroke}" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <line x1="${pad}" y1="${zeroY}" x2="${W - pad}" y2="${zeroY}"
              stroke="rgba(255,255,255,.22)" stroke-width="1" stroke-dasharray="4 6"/>
        <path d="${area}" fill="url(#${fillId})"/>
        <path d="${line}" fill="none" stroke="${stroke}" stroke-width="2.4"
              stroke-linejoin="round" stroke-linecap="round"/>
        ${coords
          .map(
            (c, i) =>
              `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="3" fill="#04070c" stroke="${stroke}" stroke-width="2"><title>${esc(
                points[i].x.homeTeam +
                  " v " +
                  points[i].x.awayTeam +
                  " — " +
                  signed(points[i].y, 2) +
                  "u"
              )}</title></circle>`
          )
          .join("")}
      </svg>`;
  }

  /* ---------------- leaderboard ---------------- */

  function leaderboardRows() {
    const handles = Array.from(new Set(tips.map((t) => t.author.handle)));
    const rows = handles.map((handle) => {
      const author = tipsterByHandle(handle);
      const list = tips.filter((t) => t.author.handle === handle);
      return Object.assign({ author }, statsFor(list));
    });
    rows.sort((a, b) => {
      const aS = a.settled >= 3;
      const bS = b.settled >= 3;
      if (aS && bS) return b.roi - a.roi;
      if (aS) return -1;
      if (bS) return 1;
      return b.total - a.total;
    });
    return rows;
  }

  function boardTable(rows, compact) {
    if (!rows.length) {
      return `<div class="empty"><div class="big">🏆</div><p>No tipsters yet.</p></div>`;
    }
    const maxRoi = Math.max.apply(null, rows.map((r) => Math.abs(r.roi)).concat([1]));
    const rankClass = (i) => (i === 0 ? "gold" : i === 1 ? "silver" : i === 2 ? "bronze" : "");

    return `
      <div class="board">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Tipster</th>
              <th>Settled</th>
              <th>Hit rate</th>
              <th>ROI</th>
              ${compact ? "" : "<th>P/L</th><th style='min-width:120px'>Form</th>"}
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (r, i) => `
              <tr>
                <td><span class="rank ${rankClass(i)}">${i + 1}</span></td>
                <td>
                  <span class="who">
                    <span class="avatar" aria-hidden="true">${esc(r.author.avatar)}</span>
                    <span>
                      <span class="name">${esc(r.author.name)}</span>
                      <span class="handle">@${esc(r.author.handle)}${
                  r.author.role ? " · " + esc(r.author.role) : ""
                }</span>
                    </span>
                  </span>
                </td>
                <td class="num">${r.settled}</td>
                <td class="num">${r.hitRate.toFixed(0)}%</td>
                <td class="num ${r.roi >= 0 ? "pos" : "neg"}">${signed(r.roi)}%</td>
                ${
                  compact
                    ? ""
                    : `<td class="num ${r.profit >= 0 ? "pos" : "neg"}">${signed(
                        r.profit,
                        2
                      )}u</td>
                       <td>
                         <span class="bar" title="${signed(r.roi)}% ROI"><i style="width:${Math.max(
                        6,
                        Math.round((Math.abs(r.roi) / maxRoi) * 100)
                      )}%;${r.roi < 0 ? "background:linear-gradient(90deg,#be123c,#fb7185)" : ""}"></i></span>
                       </td>`
                }
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>`;
  }

  function renderLeaderboardPage() {
    const host = $("#board");
    if (!host) return;
    const rows = leaderboardRows();
    host.innerHTML = boardTable(rows, false);

    const noteHost = $("#board-note");
    if (noteHost) {
      noteHost.textContent = `${rows.length} tipsters ranked by ROI on settled bets (minimum 3 settled). Ties broken by volume.`;
    }

    const top = rows[0];
    const heroHost = $("#board-hero");
    if (heroHost && top) {
      heroHost.innerHTML = `
        <div class="hero-card-head">
          <h2>Leading tipster</h2>
          <span class="status-pill won" style="margin-left:0">#1</span>
        </div>
        <div style="display:flex;align-items:center;gap:12px;padding:16px 0">
          <span class="avatar" style="width:44px;height:44px;font-size:20px">${esc(
            top.author.avatar
          )}</span>
          <span>
            <span style="display:block;font-weight:800;font-size:16px">${esc(
              top.author.name
            )}</span>
            <span class="small muted">@${esc(top.author.handle)}</span>
          </span>
        </div>
        <dl style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px">
          <div style="background:rgba(0,0,0,.3);border-radius:10px;padding:9px">
            <dt class="small muted">ROI</dt>
            <dd class="num ${top.roi >= 0 ? "pos" : "neg"}" style="margin:0">${signed(top.roi)}%</dd>
          </div>
          <div style="background:rgba(0,0,0,.3);border-radius:10px;padding:9px">
            <dt class="small muted">Profit</dt>
            <dd class="num ${top.profit >= 0 ? "pos" : "neg"}" style="margin:0">${signed(
        top.profit,
        2
      )}u</dd>
          </div>
        </dl>`;
    }
  }

  /* ---------------- about page ---------------- */

  function renderAbout() {
    const host = $("#bio-card");
    if (!host) return;

    const lead =
      TIPSTERS.find((t) => t.role && /lead/i.test(t.role)) ||
      TIPSTERS[0] ||
      { name: SITE.brand, avatar: "⚽", handle: "" };

    const bio =
      SITE.heroBio ||
      lead.bio ||
      "Independent football tipping, published before kick-off and settled honestly.";

    host.innerHTML = `
      <div class="bio-head">
        <span class="bio-avatar" aria-hidden="true">${esc(lead.avatar || "⚽")}</span>
        <div>
          <p class="bio-name">${esc(lead.name || SITE.brand)}</p>
          <p class="bio-role">${esc(lead.role || "Tipster")}${lead.handle ? " · @" + esc(lead.handle) : ""}</p>
        </div>
      </div>
      <p class="bio-text">${esc(bio)}</p>`;

    const behind = $("#behind-bio");
    if (behind && bio) behind.textContent = bio;

    const tg = $("#telegram-block");
    const link = $("#telegram-link");
    if (tg && link && SITE.telegram) {
      link.href = SITE.telegram;
      link.textContent = `Join the Telegram channel ${telegramHandle(SITE.telegram)} →`;
      tg.hidden = false;
    }

    const heroTg = $("#hero-telegram");
    if (heroTg && SITE.telegram) heroTg.href = SITE.telegram;
    else if (heroTg) heroTg.hidden = true;
  }

  /* ---------------- init ---------------- */

  function init() {
    loadContent();
    mountShell();
    wireCopy();
    const page = document.body.getAttribute("data-page") || "home";
    if (page === "home") renderHome();
    if (page === "tips") renderTipsPage();
    if (page === "results") renderResultsPage();
    if (page === "leaderboard") renderLeaderboardPage();
    if (page === "about") renderAbout();
    const yearEls = $$("[data-year]");
    yearEls.forEach((el) => (el.textContent = new Date().getFullYear()));
  }

  function start() {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }

  if (window.__contentReady && window.__contentReady.then) {
    window.__contentReady.then(start);
  } else {
    start();
  }
})();

/* =========================================================
   Share bar — copy link / WhatsApp / Telegram / native share
   ========================================================= */
(function () {
  "use strict";

  function wire() {
    var copyBtn = document.getElementById("copy-link");
    if (!copyBtn) return;

    var url = location.href.split("#")[0];
    var text = "Free football betting tips with a public record — every pick posted before kick-off.";

    copyBtn.addEventListener("click", function () {
      var done = function () {
        copyBtn.textContent = "✅ Copied";
        setTimeout(function () {
          copyBtn.textContent = "🔗 Copy link";
        }, 1800);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(done).catch(function () {
          window.prompt("Copy this link:", url);
        });
      } else {
        window.prompt("Copy this link:", url);
      }
    });

    var wa = document.getElementById("share-wa");
    if (wa) wa.href = "https://wa.me/?text=" + encodeURIComponent(text + " " + url);

    var tg = document.getElementById("share-tg");
    if (tg)
      tg.href =
        "https://t.me/share/url?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(text);

    var nativeBtn = document.getElementById("share-native");
    if (nativeBtn && navigator.share) {
      nativeBtn.hidden = false;
      nativeBtn.addEventListener("click", function () {
        navigator.share({ title: "UkAaB — Football Tips", text: text, url: url }).catch(function () {});
      });
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", wire);
  else wire();
})();
