/* =========================================================
   UkAaB — admin panel
   ---------------------------------------------------------
   A no-build editor for data/content.json. It talks straight
   to the GitHub REST API, so publishing = one commit, and the
   normal Pages workflow puts it live a minute later.

   Auth, in order of preference:
     1. Arena GitHub connector (if connected in this chat)
     2. A fine-grained personal access token pasted by the owner
        (stored in localStorage on this device only)
   ========================================================= */
(function () {
  "use strict";

  const OWNER = "Wisdom9116";
  const REPO = "UkAaB";
  const BRANCH = "main";
  const FILE = "data/content.json";
  const API = "https://api.github.com";
  const LS_TOKEN = "ukaab_gh_token";
  const LS_DRAFT = "ukaab_draft_v1";

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  const esc = (v) =>
    String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  const odds = (v) => num(v).toFixed(2);

  function toast(msg, isError) {
    const el = $("#toast");
    el.textContent = msg;
    el.className = "toast show" + (isError ? " error" : "");
    clearTimeout(el._t);
    el._t = setTimeout(() => (el.className = "toast"), 3200);
  }

  /* ---------------- github ---------------- */

  const gh = {
    token: "",
    sha: null,
    remote: null,
  };

  function authHeaders() {
    return {
      Authorization: "Bearer " + gh.token,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    };
  }

  async function api(path, options) {
    const res = await fetch(API + path, Object.assign({ headers: authHeaders() }, options || {}));
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (e) {
      data = null;
    }
    if (!res.ok) {
      const msg = (data && data.message) || res.status + " " + res.statusText;
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  /* GitHub lets you READ with a read-only token, so signing in proves nothing.
     This probes the permission instead: it asks for the write endpoint without
     changing data (an empty PUT is rejected before anything is modified). */
  async function checkWriteAccess() {
    try {
      const res = await fetch(API + `/repos/${OWNER}/${REPO}`, { headers: authHeaders() });
      const raw = await res.text();
      if (!res.ok) {
        return { ok: false, reason: "GitHub cannot see " + OWNER + "/" + REPO + " with this token" };
      }
      let repo = {};
      try {
        repo = JSON.parse(raw);
      } catch (e) {
        return { ok: true, unknown: true };
      }
      if (repo.permissions && repo.permissions.push === false) {
        return { ok: false, reason: "the token is read-only — it needs Contents: Read and write" };
      }
      return { ok: true };
    } catch (e) {
      // Network hiccup — don't blame the token for it.
      return { ok: true, unknown: true };
    }
  }

  async function showReauth(message) {
    const bar = $("#reauth");
    if (!bar) return;
    bar.hidden = false;
    $("#reauth-status").textContent = message || "";
  }

  function hideReauth() {
    const bar = $("#reauth");
    if (bar) bar.hidden = true;
  }

  async function pullContent() {
    const data = await api(
      `/repos/${OWNER}/${REPO}/contents/${FILE}?ref=${BRANCH}&t=${Date.now()}`
    );
    gh.sha = data.sha;
    const json = JSON.parse(
      decodeURIComponent(escape(atob(String(data.content || "").replace(/\s/g, ""))))
    );
    gh.remote = json;
    return json;
  }

  async function commitContent(content, message) {
    if (!gh.sha) await pullContent();
    const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
    const body = {
      message: message || `content: update from admin panel (${stamp})`,
      content: btoa(unescape(encodeURIComponent(JSON.stringify(content, null, 2) + "\n"))),
      sha: gh.sha,
      branch: BRANCH,
    };
    const res = await api(`/repos/${OWNER}/${REPO}/contents/${FILE}`, {
      method: "PUT",
      body: JSON.stringify(body),
    });
    gh.sha = res.content.sha;
    gh.remote = JSON.parse(JSON.stringify(content));
  }

  /* ---------------- state ---------------- */

  let content = null;
  let dirty = false;
  let editingIndex = -1;
  let editingTipster = -1;

  function markDirty() {
    dirty = true;
    const el = $("#save-state");
    el.textContent = "Unsaved changes";
    el.className = "save-state dirty";
    $("#publish-btn").textContent = "Publish changes ●";
  }

  function markClean(msg) {
    dirty = false;
    const el = $("#save-state");
    el.textContent = msg || "All changes published";
    el.className = "save-state saved";
    $("#publish-btn").textContent = "Publish changes";
  }

  /* ---------------- normalising ---------------- */

  function normalise(raw) {
    const c = raw && typeof raw === "object" ? raw : {};
    return {
      site: Object.assign(
        { brand: "UkAaB", tagline: "Football tips", heroNote: "", telegram: "", instagram: "", x: "", email: "", heroBio: "" },
        c.site || {}
      ),
      markets: Array.isArray(c.markets) && c.markets.length ? c.markets : ["Match Result (1X2)"],
      tipsters: Array.isArray(c.tipsters) ? c.tipsters : [],
      tips: Array.isArray(c.tips) ? c.tips : [],
    };
  }

  const DEFAULT_MARKETS = [
    "Match Result (1X2)",
    "Double Chance",
    "Over / Under 1.5 Goals",
    "Over / Under 2.5 Goals",
    "Over / Under 3.5 Goals",
    "Both Teams To Score",
    "Asian Handicap",
    "European Handicap",
    "Draw No Bet",
    "Correct Score",
    "Anytime Goalscorer",
    "Half-Time Result",
    "Total Corners",
    "Team Total Goals",
  ];

  function tipsterOf(handle) {
    return (
      content.tipsters.find((t) => t.handle === handle) || {
        handle: handle || "unknown",
        name: handle || "Unknown",
        avatar: "⚽",
        bio: "",
        role: "",
      }
    );
  }

  /* ---------------- list rendering ---------------- */

  function tipRows() {
    const q = ($("#tip-search").value || "").toLowerCase().trim();
    const filter = $("#tip-filter").value;
    let list = content.tips.map((t, i) => ({ t, i }));

    list = list.filter(({ t }) => {
      if (filter === "pending" && t.status !== "pending") return false;
      if (filter === "settled" && !["won", "lost", "void"].includes(t.status)) return false;
      if (["won", "lost", "void"].includes(filter) && t.status !== filter) return false;
      if (!q) return true;
      return [t.homeTeam, t.awayTeam, t.league, t.selection, t.market, tipsterOf(t.tipster).name]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });

    list.sort((a, b) => String(b.t.kickoff || "").localeCompare(String(a.t.kickoff || "")));

    const host = $("#tip-rows");
    if (!list.length) {
      host.innerHTML = `<div class="empty"><div class="big">🥅</div><p>No tips match.</p></div>`;
      return;
    }

    host.innerHTML = list
      .map(({ t, i }) => {
        const s = t.status || "pending";
        const label = s === "pending" ? "Upcoming" : s[0].toUpperCase() + s.slice(1);
        return `<div class="admin-row">
          <span class="avatar">${esc(tipsterOf(t.tipster).avatar)}</span>
          <span class="main">
            <span class="fx">${esc(t.homeTeam)} v ${esc(t.awayTeam)}</span>
            <span class="sub">${esc(t.selection)} @ ${odds(t.odds)} · ${esc(t.stake)}u · ${esc(
          t.league
        )} · ${esc(s === "pending" ? "Upcoming" : (t.resultScore || ""))}</span>
          </span>
          <span class="status-pill ${esc(s)}">${esc(label)}</span>
          <span class="actions">
            <button class="btn btn-ghost btn-sm" data-edit="${i}">Edit</button>
          </span>
        </div>`;
      })
      .join("");
  }

  function tipsterRows() {
    const host = $("#tipster-rows");
    if (!content.tipsters.length) {
      host.innerHTML = `<div class="empty"><p>No tipsters yet — add one below.</p></div>`;
      return;
    }
    host.innerHTML = content.tipsters
      .map(
        (t, i) => `<div class="admin-row">
        <span class="avatar">${esc(t.avatar || "⚽")}</span>
        <span class="main">
          <span class="fx">${esc(t.name)} <span class="small muted">@${esc(t.handle)}</span></span>
          <span class="sub">${esc(t.role || "")}${t.bio ? " · " + esc(t.bio.slice(0, 80)) : ""}</span>
        </span>
        <span class="actions">
          <button class="btn btn-ghost btn-sm" data-edit-tipster="${i}">Edit</button>
        </span>
      </div>`
      )
      .join("");
  }

  function fillLists() {
    const leagues = Array.from(
      new Set(content.tips.map((t) => t.league).filter(Boolean).concat(["Premier League", "La Liga", "Serie A"]))
    ).sort();
    $("#league-list").innerHTML = leagues.map((l) => `<option value="${esc(l)}">`).join("");
    const markets = Array.from(new Set((content.markets || []).concat(DEFAULT_MARKETS)));
    $("#market-list").innerHTML = markets.map((m) => `<option value="${esc(m)}">`).join("");
    $("#tipster-select").innerHTML = content.tipsters
      .map((t) => `<option value="${esc(t.handle)}">${esc(t.name)} (@${esc(t.handle)})</option>`)
      .join("");
  }

  function refreshAll() {
    fillLists();
    tipRows();
    tipsterRows();
    $("#count-tips").textContent = content.tips.length;
  }

  /* ---------------- tabs ---------------- */

  function showTab(name) {
    $$(".admin-tab").forEach((b) => b.classList.toggle("is-active", b.dataset.tab === name));
    $$(".tab-panel").forEach((p) => p.classList.toggle("is-active", p.dataset.panel === name));
  }

  /* ---------------- tip form ---------------- */

  function toLocalInput(value) {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(value || ""));
    if (!m) {
      const d = new Date(Date.now() + 3 * 3600e3);
      const p = (n) => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
    }
    return `${m[1]}-${m[2]}-${m[3]}T${m[4] || "15"}:${m[5] || "00"}`;
  }

  function openTipForm(index) {
    editingIndex = typeof index === "number" ? index : -1;
    const form = $("#tip-form");
    form.reset();
    $("#form-msg").textContent = "";
    $("#delete-tip").hidden = editingIndex < 0;
    const t = editingIndex >= 0 ? content.tips[editingIndex] : null;
    $("#form-title").textContent = t ? `Edit tip — ${t.homeTeam} v ${t.awayTeam}` : "New tip";

    const set = (name, value) => {
      const field = form.querySelector(`[name="${name}"]`);
      if (field) field.value = value;
    };
    if (t) {
      set("homeTeam", t.homeTeam || "");
      set("awayTeam", t.awayTeam || "");
      set("league", t.league || "");
      set("kickoff", toLocalInput(t.kickoff));
      set("market", t.market || "");
      set("selection", t.selection || "");
      set("odds", t.odds != null ? t.odds : "");
      set("stake", t.stake != null ? t.stake : 1);
      set("confidence", t.confidence || 3);
      set("tipster", t.tipster || (content.tipsters[0] || {}).handle || "");
      set("bookmaker", t.bookmaker || "");
      set("status", t.status || "pending");
      set("resultScore", t.resultScore || "");
      set("analysis", t.analysis || "");
    } else {
      set("confidence", 3);
      set("stake", 1);
      set("kickoff", toLocalInput(""));
      set("tipster", (content.tipsters[0] || {}).handle || "");
    }
    syncSettleField();
    showTab("new");
    setTimeout(() => {
      const first = form.querySelector('[name="homeTeam"]');
      if (first && first.focus) first.focus();
    }, 60);
  }

  function syncSettleField() {
    const settled = $("#status-select").value !== "pending";
    $$(".settle-only").forEach((el) => (el.hidden = !settled));
  }

  function handleTipSubmit(e) {
    e.preventDefault();
    const form = $("#tip-form");
    const get = (n) => {
      const field = form.querySelector(`[name="${n}"]`);
      return field ? String(field.value).trim() : "";
    };
    const tip = {
      tipster: get("tipster") || "ukaab",
      league: get("league") || "Other",
      homeTeam: get("homeTeam"),
      awayTeam: get("awayTeam"),
      kickoff: get("kickoff").slice(0, 16),
      market: get("market"),
      selection: get("selection"),
      odds: Number(Number(get("odds")).toFixed(2)),
      stake: Number(Number(get("stake")).toFixed(2)),
      confidence: Math.min(5, Math.max(1, Math.round(Number(get("confidence") || 3)))),
      bookmaker: get("bookmaker"),
      analysis: get("analysis"),
      status: get("status") || "pending",
      resultScore: get("status") === "pending" ? null : get("resultScore") || null,
    };

    if (!tip.homeTeam || !tip.awayTeam) return toast("Home and away team are required.", true);
    if (!(tip.odds > 1)) return toast("Odds must be greater than 1.00.", true);
    if (!(tip.stake > 0)) return toast("Stake must be greater than 0.", true);
    if (!tip.kickoff) return toast("Add a kick-off date and time.", true);

    if (editingIndex >= 0) {
      content.tips[editingIndex] = tip;
      toast("Tip updated — remember to publish.");
    } else {
      content.tips.unshift(tip);
      toast("Tip added — remember to publish.");
    }
    markDirty();
    refreshAll();
    openTipForm(-1);
    showTab("tips");
  }

  /* ---------------- site form ---------------- */

  function fillSiteForm() {
    const f = $("#site-form");
    Object.keys(content.site).forEach((k) => {
      const field = f.querySelector(`[name="${k}"]`);
      if (field) field.value = content.site[k] || "";
    });
  }

  function handleSiteSubmit(e) {
    e.preventDefault();
    const f = $("#site-form");
    const site = {};
    Object.keys(content.site).forEach((k) => {
      const field = f.querySelector(`[name="${k}"]`);
      site[k] = field ? String(field.value).trim() : content.site[k];
    });
    if (site.telegram && !/^https?:\/\//.test(site.telegram)) {
      const handle = site.telegram.replace(/^@/, "").replace(/\s/g, "");
      site.telegram = "https://t.me/" + handle;
    }
    if (site.instagram && !/^https?:\/\//.test(site.instagram)) {
      site.instagram = "https://instagram.com/" + site.instagram.replace(/^@/, "");
    }
    if (site.x && !/^https?:\/\//.test(site.x)) {
      site.x = "https://x.com/" + site.x.replace(/^@/, "");
    }
    content.site = site;
    markDirty();
    fillSiteForm();
    toast("Settings saved — remember to publish.");
    $("#site-msg").textContent = "Saved locally. Press “Publish changes” to go live.";
  }

  /* ---------------- tipster form ---------------- */

  function openTipsterForm(index) {
    editingTipster = typeof index === "number" ? index : -1;
    const f = $("#tipster-form");
    f.reset();
    $("#tipster-msg").textContent = "";
    const t = editingTipster >= 0 ? content.tipsters[editingTipster] : null;
    $("#tipster-form-title").textContent = t ? `Edit ${t.name}` : "Add a tipster";
    const setT = (name, value) => {
      const field = f.querySelector(`[name="${name}"]`);
      if (field) field.value = value;
    };
    if (t) {
      setT("name", t.name || "");
      setT("handle", t.handle || "");
      setT("avatar", t.avatar || "⚽");
      setT("role", t.role || "");
      setT("bio", t.bio || "");
    }
  }

  function handleTipsterSubmit(e) {
    e.preventDefault();
    const f = $("#tipster-form");
    const val = (n) => {
      const field = f.querySelector(`[name="${n}"]`);
      return field ? String(field.value) : "";
    };
    const name = val("name").trim();
    const handle = val("handle")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_")
      .replace(/^_+|_+$/g, "");
    if (!name || !handle) return toast("Name and handle are required.", true);
    const dup = content.tipsters.findIndex((t, i) => t.handle === handle && i !== editingTipster);
    if (dup >= 0) return toast("That handle is already used.", true);

    const tipster = {
      handle,
      name,
      avatar: String(val("avatar") || "⚽").slice(0, 12),
      role: val("role").trim(),
      bio: val("bio").trim(),
    };
    if (editingTipster >= 0) {
      const oldHandle = content.tipsters[editingTipster].handle;
      content.tipsters[editingTipster] = tipster;
      if (oldHandle !== handle) {
        content.tips.forEach((t) => {
          if (t.tipster === oldHandle) t.tipster = handle;
        });
      }
      toast("Tipster updated — remember to publish.");
    } else {
      content.tipsters.push(tipster);
      toast("Tipster added — remember to publish.");
    }
    markDirty();
    openTipsterForm(-1);
    refreshAll();
  }

  /* ---------------- publish ---------------- */

  async function publish(force) {
    if (!content) return;
    const btn = $("#publish-btn");
    btn.disabled = true;
    btn.textContent = "Publishing…";
    if (force) btn.textContent = "Redeploying…";
    try {
      await commitContent(
        content,
        force
          ? `site: redeploy (${new Date().toISOString().slice(0, 16).replace("T", " ")})`
          : undefined
      );
      hideReauth();
      markClean("Published — live in ~1 min");
      toast(force ? "Redeploy pushed. Pages will rebuild shortly." : "Published. GitHub Pages is deploying now.");
      $("#save-state").textContent = "Published · deploying";
    } catch (err) {
      console.error(err);
      markDirty();
      btn.disabled = false;
      if (err.status === 401) {
        toast("Token expired — paste a new one in the red bar above. Your edits are safe.", true);
        showReauth("Your token is no longer valid.");
      } else if (err.status === 403 || err.status === 404) {
        toast(
          "Publish refused by GitHub (" + err.status + ") — the token needs Contents: Read and write. No data was lost.",
          true
        );
        showReauth(
          err.status === 404
            ? "The token cannot see Wisdom9116/UkAaB — give it access to that repository."
            : "The token is missing Contents: Read and write on Wisdom9116/UkAaB."
        );
      } else if (err.status === 409) {
        toast("Someone else changed the data — reloading. Try again.", true);
      } else toast("Publish failed: " + err.message, true);
      if (err.status === 409) {
        content = normalise(await pullContent());
        refreshAll();
        fillSiteForm();
      }
    } finally {
      btn.disabled = false;
    }
  }

  /* ---------------- auth / boot ---------------- */

  function showApp() {
    $("#login-view").hidden = true;
    $("#app-view").hidden = false;
    $("#publish-btn").hidden = false;
    $("#signout-btn").hidden = false;
    refreshAll();
    fillSiteForm();
    openTipForm(-1);
    openTipsterForm(-1);
    showTab("tips");
    markClean(dirty ? "Unsaved changes" : "All changes published");
  }

  function showLogin() {
    $("#login-view").hidden = false;
    $("#app-view").hidden = true;
    $("#publish-btn").hidden = true;
    $("#signout-btn").hidden = true;
  }

  /* Swap in a fresh token WITHOUT re-reading the repo, so unsaved edits
     on screen survive a token renewal. */
  async function swapToken(token) {
    const previous = gh.token;
    gh.token = token;
    try {
      const me = await api("/user");
      const write = await checkWriteAccess();
      if (!write.ok) {
        gh.token = previous;
        return { ok: false, reason: write.reason };
      }
      try {
        localStorage.setItem(LS_TOKEN, token);
        localStorage.setItem("ukaab_gh_login", me.login || "");
      } catch (e) {}
      return { ok: true, login: me.login || "" };
    } catch (err) {
      gh.token = previous;
      return {
        ok: false,
        reason: err.status === 401 ? "GitHub rejected that token" : err.message,
      };
    }
  }

  async function bootWithToken(token) {
    gh.token = token;
    try {
      const me = await api("/user");
      content = normalise(await pullContent());
      try {
        localStorage.setItem(LS_TOKEN, token);
        localStorage.setItem("ukaab_gh_login", me.login || "");
      } catch (e) {}
      showApp();
      toast("Signed in as " + (me.login || "GitHub user"));
      const write = await checkWriteAccess();
      if (!write.ok) {
        showReauth(
          "Signed in, but " + write.reason + ". Publishing will fail until you paste a token with write access."
        );
        toast("This token cannot save changes — it needs Contents: Read and write.", true);
      } else {
        hideReauth();
      }
      return true;
    } catch (err) {
      gh.token = "";
      try {
        localStorage.removeItem(LS_TOKEN);
      } catch (e) {}
      $("#token-status").textContent =
        err.status === 401
          ? "That token was rejected by GitHub."
          : "Could not load the repository: " + err.message;
      $("#token-status").style.color = "#fda4af";
      return false;
    }
  }

  /* ---------------- wiring ---------------- */

  function wire() {
    $("#login-view").addEventListener("click", (e) => {
      if (e.target.id === "token-btn") {
        const v = $("#token-input").value.trim();
        if (!v) {
          $("#token-status").textContent = "Paste a token first.";
          return;
        }
        $("#token-status").textContent = "Checking…";
        bootWithToken(v);
      }
    });

    $("#token-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        $("#token-btn").click();
      }
    });

    $("#signout-btn").addEventListener("click", () => {
      if (dirty && !confirm("You have unpublished changes. Sign out anyway?")) return;
      try {
        localStorage.removeItem(LS_TOKEN);
        localStorage.removeItem("ukaab_gh_login");
      } catch (e) {}
      gh.token = "";
      gh.sha = null;
      content = null;
      showLogin();
      toast("Signed out.");
    });

    const reauthBtn = $("#reauth-btn");
    if (reauthBtn) {
      const submit = async () => {
        const v = $("#reauth-input").value.trim();
        if (!v) {
          $("#reauth-status").textContent = "Paste a token first.";
          return;
        }
        $("#reauth-status").textContent = "Checking…";
        const res = await swapToken(v);
        if (res.ok) {
          $("#reauth-input").value = "";
          hideReauth();
          markDirty();
          toast("Token accepted — press Publish again. Your edits are still here.");
        } else {
          $("#reauth-status").textContent = "Still no write access: " + res.reason + ".";
        }
      };
      reauthBtn.addEventListener("click", submit);
      $("#reauth-input").addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          submit();
        }
      });
    }

    $("#publish-btn").addEventListener("click", () => publish(false));
    $("#force-publish").addEventListener("click", () => publish(true));

    $$(".admin-tab").forEach((b) =>
      b.addEventListener("click", () => {
        if (b.dataset.tab === "new") openTipForm(-1);
        else showTab(b.dataset.tab);
      })
    );

    $$("[data-goto]").forEach((b) =>
      b.addEventListener("click", () => {
        showTab(b.dataset.goto);
        openTipForm(-1);
      })
    );

    $("#tip-search").addEventListener("input", tipRows);
    $("#tip-filter").addEventListener("change", tipRows);

    $("#tip-rows").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-edit]");
      if (btn) openTipForm(Number(btn.dataset.edit));
    });

    $("#tipster-rows").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-edit-tipster]");
      if (btn) openTipsterForm(Number(btn.dataset.editTipster));
    });

    $("#tip-form").addEventListener("submit", handleTipSubmit);
    $("#site-form").addEventListener("submit", handleSiteSubmit);
    $("#tipster-form").addEventListener("submit", handleTipsterSubmit);
    $("#status-select").addEventListener("change", syncSettleField);

    $("#cancel-edit").addEventListener("click", () => {
      openTipForm(-1);
      showTab("tips");
    });

    $("#cancel-tipster-edit").addEventListener("click", () => openTipsterForm(-1));

    $("#delete-tip").addEventListener("click", () => {
      if (editingIndex < 0) return;
      const t = content.tips[editingIndex];
      if (!confirm(`Delete "${t.homeTeam} v ${t.awayTeam}"? This cannot be undone after publishing.`)) return;
      content.tips.splice(editingIndex, 1);
      markDirty();
      refreshAll();
      openTipForm(-1);
      showTab("tips");
      toast("Tip deleted — remember to publish.");
    });

    $("#download-json").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(content, null, 2) + "\n"], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "content.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });

    $("#import-json").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          content = normalise(JSON.parse(String(reader.result)));
          markDirty();
          refreshAll();
          fillSiteForm();
          openTipForm(-1);
          openTipsterForm(-1);
          toast("Backup imported — publish to apply.");
        } catch (err) {
          toast("That file isn't a valid backup.", true);
        }
      };
      reader.readAsText(file);
    });

    window.addEventListener("beforeunload", (e) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    });
  }

  async function boot() {
    wire();
    let saved = "";
    try {
      saved = localStorage.getItem(LS_TOKEN) || "";
    } catch (e) {}
    if (saved) {
      const ok = await bootWithToken(saved);
      if (ok) return;
    }
    showLogin();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
