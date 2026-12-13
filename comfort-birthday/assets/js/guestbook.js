/* ==========================================================================
   Comfort Yevu — guestbook
   Guests write a birthday wish. It is saved on their own device (localStorage)
   and then sent to Comfort on WhatsApp with one tap.

   Why not post it to a server? This is a static GitHub Pages site — there's no
   backend to store messages, and adding one would mean collecting visitors'
   data and paying for hosting. Saving locally + a one-tap WhatsApp hand-off
   keeps every promise honest: nothing leaves the guest's phone unless they
   choose to send it.
   ========================================================================== */

(function () {
  "use strict";

  const KEY = "gomo-wishes-v1";
  const PHONE = "233553588151"; // Comfort, in international format
  const $ = (s, r) => (r || document).querySelector(s);

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (_) {
      return [];
    }
  }

  function save(list) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
    } catch (_) {
      /* private mode — the wish still goes via WhatsApp below */
    }
  }

  function render() {
    const ul = $("#gb-list");
    if (!ul) return;
    const list = load();
    ul.innerHTML = "";
    list.slice().reverse().forEach((wish) => {
      const li = document.createElement("li");
      li.className = "gb-item";

      const b = document.createElement("blockquote");
      b.textContent = wish.text;
      const meta = document.createElement("footer");
      meta.innerHTML = "<span></span>";
      meta.appendChild(document.createTextNode(wish.name + " · " + wish.when));

      const resend = document.createElement("a");
      resend.className = "gb-resend";
      resend.href = waLink(wish.name, wish.text);
      resend.target = "_blank";
      resend.rel = "noopener";
      resend.textContent = "Send again";

      li.appendChild(b);
      li.appendChild(meta);
      li.appendChild(resend);
      ul.appendChild(li);
    });
  }

  function waLink(name, text) {
    const msg =
      "Happy birthday, Comfort! 🎂\n\n" +
      "“" + text.trim() + "”\n\n" +
      "— " + name.trim() + ", with love ❤️";
    return "https://wa.me/" + PHONE + "?text=" + encodeURIComponent(msg);
  }

  function setStatus(text, tone) {
    const el = $("#gb-status");
    if (!el) return;
    el.textContent = text;
    el.className = "gb-status" + (tone ? " is-" + tone : "");
  }

  function init() {
    const form = $("#gb-form");
    if (!form) return;

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const nameEl = $("#gb-name");
      const wishEl = $("#gb-wish");
      const name = (nameEl.value || "").trim();
      const text = (wishEl.value || "").trim();

      if (!name || !text) {
        setStatus("Please add your name and a wish before signing.", "error");
        (!name ? nameEl : wishEl).focus();
        return;
      }
      if (text.length < 4) {
        setStatus("That wish is a little short — give her something to smile at.", "error");
        wishEl.focus();
        return;
      }

      const wish = {
        name,
        text,
        when: new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      };
      save(load().concat(wish));
      render();
      form.reset();
      setStatus("Your wish is saved. Opening WhatsApp so you can send it to Comfort…", "ok");

      const opened = window.open(waLink(name, text), "_blank", "noopener");
      if (!opened) setStatus("Your wish is saved. Tap “Send again” below to send it on WhatsApp.", "ok");
    });

    render();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
