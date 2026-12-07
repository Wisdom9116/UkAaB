/* =========================================================
   UkAaB — app layer
   • registers the service worker (offline + installable)
   • shows a custom "Install app" button
   • handles Android/Chrome and iPhone/iPad instructions
   • adds a small "update ready" prompt when a new deploy lands
   ========================================================= */
(function () {
  "use strict";

  // A browser without matchMedia (or an old WebView) must not stop the
  // rest of the page from working — fall back to the iOS flag.
  var isStandalone =
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches) ||
    window.navigator.standalone === true;

  var isIOS =
    /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;

  /* ---------- install prompt plumbing ---------- */

  var deferredPrompt = null;

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredPrompt = e;
    showInstallUI();
  });

  window.addEventListener("appinstalled", function () {
    deferredPrompt = null;
    hideInstallUI();
    toast("App installed — look for the UkAaB icon on your home screen ⚽");
  });

  function showInstallUI() {
    var btn = document.getElementById("install-app");
    if (btn) {
      btn.hidden = false;
      btn.textContent = "Add to home screen";
    }
  }

  function hideInstallUI() {
    var btn = document.getElementById("install-app");
    if (btn) btn.hidden = true;
  }

  function toast(msg) {
    var el = document.getElementById("toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.style.cssText =
        "position:fixed;left:50%;bottom:26px;transform:translate(-50%,18px);z-index:300;" +
        "background:#0f2b1d;border:1px solid rgba(61,220,132,.45);color:#a7f3c4;" +
        "padding:11px 18px;border-radius:12px;font-size:13px;font-weight:600;" +
        "max-width:90vw;box-shadow:0 20px 40px -20px #000;opacity:0;transition:.25s;" +
        "pointer-events:none";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    requestAnimationFrame(function () {
      el.style.opacity = "1";
      el.style.transform = "translate(-50%,0)";
    });
    clearTimeout(el._t);
    el._t = setTimeout(function () {
      el.style.opacity = "0";
      el.style.transform = "translate(-50%,18px)";
    }, 4200);
  }

  /* ---------- modal (iOS instructions + generic help) ---------- */

  function openHelp() {
    var wrap = document.createElement("div");
    wrap.className = "pwa-modal";
    wrap.innerHTML =
      '<div class="pwa-sheet" role="dialog" aria-modal="true" aria-label="Install the app">' +
      "<h3>Install UkAaB</h3>" +
      (isIOS
        ? "<p>On iPhone or iPad, in <strong>Safari</strong>:</p>" +
          "<ol><li>Tap the <strong>Share</strong> button (square with an arrow).</li>" +
          "<li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>" +
          "<li>Tap <strong>Add</strong> — the app appears on your home screen.</li></ol>" +
          "<p class='small muted'>On iPhone, only Safari can install web apps.</p>"
        : "<p>On <strong>Android / Chrome</strong>:</p>" +
          "<ol><li>Open the browser menu (⋮).</li>" +
          "<li>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>" +
          "<li>Confirm — UkAaB opens fullscreen like a native app.</li></ol>" +
          "<p class='small muted'>On desktop Chrome or Edge, look for the install icon in the address bar.</p>") +
      '<button class="btn btn-primary pwa-close" type="button">Got it</button>' +
      "</div>";
    document.body.appendChild(wrap);
    document.body.style.overflow = "hidden";
    function close() {
      wrap.remove();
      document.body.style.overflow = "";
    }
    wrap.addEventListener("click", function (e) {
      if (e.target === wrap || e.target.classList.contains("pwa-close")) close();
    });
    document.addEventListener("keydown", function esc(e) {
      if (e.key === "Escape") {
        close();
        document.removeEventListener("keydown", esc);
      }
    });
  }

  /* ---------- wire the hero buttons ---------- */

  function wireInstall() {
    var btn = document.getElementById("install-app");
    if (!btn) return;

    if (isStandalone) {
      var row = document.getElementById("install-row");
      if (row) row.hidden = true;
      return;
    }

    btn.addEventListener("click", function () {
      if (deferredPrompt && typeof deferredPrompt.prompt === "function") {
        try {
          deferredPrompt.prompt();
          var choice = deferredPrompt.userChoice;
          if (choice && typeof choice.then === "function") {
            choice.then(function (result) {
              if (result && result.outcome === "accepted") hideInstallUI();
            });
          }
          deferredPrompt = null;
          return;
        } catch (err) {
          deferredPrompt = null;
        }
      }
      openHelp();
    });

    // iOS never fires beforeinstallprompt. Apple users can't install an APK,
    // so promote "Add to Home Screen" there and keep the APK as a footnote.
    if (isIOS) {
      var apk = document.getElementById("android-download");
      var hint = document.getElementById("install-hint");
      if (apk) {
        apk.textContent = "Android version (APK)";
        apk.className = "btn btn-ghost btn-sm";
      }
      if (hint) hint.textContent = "iPhone: install the app from Safari in two taps";
    }
  }

  /* ---------- service worker ---------- */

  function register() {
    if (!("serviceWorker" in navigator)) return;
    if (location.protocol === "file:") return;

    window.addEventListener("load", function () {
      // the worker lives at the site root, so resolve it explicitly — fixture
      // pages live one or two directories deep (tips/<slug>/)
      var swUrl = location.pathname.indexOf("/UkAaB/") > -1 ? "/UkAaB/sw.js" : "sw.js";
      navigator.serviceWorker
        .register(swUrl, { scope: "/UkAaB/" })
        .then(function (reg) {
          reg.addEventListener("updatefound", function () {});
          if (reg.waiting) offerUpdate(reg);
          reg.addEventListener("updatefound", function () {
            var sw = reg.installing;
            if (!sw) return;
            sw.addEventListener("statechange", function () {
              if (sw.state === "installed" && navigator.serviceWorker.controller) {
                offerUpdate(reg);
              }
            });
          });
        })
        .catch(function () {
          /* offline support simply stays off */
        });
    });
  }

  function offerUpdate(reg) {
    if (document.getElementById("update-bar")) return;
    var bar = document.createElement("div");
    bar.id = "update-bar";
    bar.style.cssText =
      "position:fixed;left:12px;right:12px;bottom:12px;z-index:250;display:flex;" +
      "align-items:center;gap:10px;justify-content:space-between;padding:10px 14px;" +
      "border-radius:14px;background:#0b1a13;border:1px solid rgba(61,220,132,.45);" +
      "color:#bdf5d3;font-size:13px;font-weight:600;box-shadow:0 20px 40px -24px #000";
    bar.innerHTML =
      "<span>New tips available</span>" +
      '<button class="btn btn-primary btn-sm" type="button">Refresh</button>';
    bar.querySelector("button").addEventListener("click", function () {
      if (reg.waiting) {
        reg.waiting.postMessage("skip-waiting");
        setTimeout(function () {
          location.reload();
        }, 300);
      } else {
        location.reload();
      }
    });
    document.body.appendChild(bar);
  }

  function syncDownloadLink() {
    var link = document.getElementById("android-download");
    if (!link) return;
    // always resolve to the newest build, whatever the page was cached with
    var base = location.pathname.replace(/[^/]*$/, "");
    var prefix = /\/UkAaB\//.test(location.pathname) ? "/UkAaB/" : base;
    link.href = location.origin + prefix + "downloads/ukaab-latest.apk";
  }

  function start() {
    wireInstall();
    syncDownloadLink();
    register();
    // Android/desktop Chrome and Edge: the row shows on its own once the
    // install prompt arrives. iOS never sends one, so show it after a moment
    // so people know they can add it to the home screen.
    if (isIOS && !isStandalone) {
      setTimeout(function () {
        var btn = document.getElementById("install-app");
        if (btn) {
          btn.hidden = false;
          btn.textContent = "📲 Add to Home Screen";
          btn.className = "btn btn-primary btn-sm";
        }
      }, 900);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
