/* ==========================================================================
   Comfort Yevu — birthday page behaviour
   - floating petals (ambient)
   - reveal-on-scroll
   - gallery: reads assets/media/manifest.json, renders whatever Wisdom has
     uploaded; until then the "coming soon" placeholders stay in view.
     To add media without touching JSON: just drop files into
     assets/media/ named 01-photo.jpg, 02-video.mp4, ... (alt = caption).
   ========================================================================== */

(function () {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /* ---------------------------------------------------------------- petals */
  const PETAL_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c3.6 2.2 6 5.6 6 9.4 0 4.4-3.2 8.4-6 10.6-2.8-2.2-6-6.2-6-10.6C6 7.6 8.4 4.2 12 2Z" fill="currentColor" opacity=".85"/><path d="M12 4.4v15" stroke="rgba(255,255,255,.55)" stroke-width=".8" stroke-linecap="round"/></svg>';

  function petals() {
    const field = $("#petals");
    if (!field || reduceMotion) return;
    const palette = ["#e9b3a4", "#f2c9bb", "#a9cfc1", "#d8bc7e", "#bcd9cc"];
    const count = window.innerWidth < 700 ? 9 : 15;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const p = document.createElement("span");
      p.className = "petal";
      p.innerHTML = PETAL_SVG;
      p.style.left = Math.random() * 100 + "%";
      p.style.color = palette[i % palette.length];
      p.style.setProperty("--size", 10 + Math.random() * 16 + "px");
      p.style.setProperty("--fall", 13 + Math.random() * 16 + "s");
      p.style.setProperty("--delay", -(Math.random() * 28) + "s");
      p.style.setProperty("--drift", (Math.random() * 160 - 80).toFixed(0) + "px");
      p.style.setProperty("--spin", Math.round(Math.random() * 520 - 260) + "deg");
      frag.appendChild(p);
    }
    field.appendChild(frag);
  }

  /* ------------------------------------------------------- reveal on scroll */
  function reveals() {
    const items = $$("[data-reveal]");
    if (reduceMotion || !("IntersectionObserver" in window)) {
      items.forEach((el) => el.classList.add("is-in"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            io.unobserve(entry.target);
          }
        });
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.12 }
    );
    items.forEach((el) => io.observe(el));
  }

  /* ---------------------------------------------------- sticky top bar */
  function stickyBar() {
    const bar = $("#topbar");
    if (!bar) return;
    const onScroll = () => bar.classList.toggle("is-stuck", window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  /* --------------------------------------------------------- date label */
  function today() {
    const el = $("#today-label");
    if (!el) return;
    // The page is a birthday keepsake: show today's real date, formatted warmly.
    try {
      const parts = new Intl.DateTimeFormat("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
      }).format(new Date());
      el.textContent = parts;
    } catch (_) {
      /* keep the static fallback */
    }
  }

  /* --------------------------------------------------------- gallery */
  const IMG_EXT = /\.(jpe?g|png|webp|avif|gif|svg)$/i;
  const VID_EXT = /\.(mp4|webm|ogv|mov|m4v)$/i;

  function prettyName(file) {
    return file
      .replace(/^[0-9]+[-_. ]*/, "")
      .replace(/\.[a-z0-9]+$/i, "")
      .replace(/[-_]+/g, " ")
      .trim();
  }

  function normalizeManifest(data) {
    if (!data) return null;
    if (Array.isArray(data)) return data;
    if (Array.isArray(data.items)) return data.items;
    return null;
  }

  async function fetchManifest() {
    const paths = ["assets/media/manifest.json", "assets/media/manifest.js"];
    for (const path of paths) {
      try {
        const res = await fetch(path, { cache: "no-cache" });
        if (!res.ok) continue;
        if (path.endsWith(".js")) {
          // manifest.js form: window.GOMPO_MEDIA = [...]
          const text = await res.text();
          const json = text.replace(/^\s*window\.GOMPO_MEDIA\s*=\s*/m, "").replace(/;\s*$/, "");
          return normalizeManifest(JSON.parse(json));
        }
        return normalizeManifest(await res.json());
      } catch (_) {
        /* try next */
      }
    }
    return null;
  }

  // Manifest entries look like:
  //   { "src": "01-laughing.jpg", "alt": "...", "caption": "..." }
  //   { "src": "12-dance.mp4", "poster": "12-dance.jpg", "caption": "..." }
  function renderGallery(items) {
    const grid = $("#gallery-grid");
    const placeholder = $("[data-gallery-placeholder]");
    if (!grid || !placeholder || !Array.isArray(items) || !items.length) return;

    const frag = document.createDocumentFragment();
    items.forEach((raw, i) => {
      const item = typeof raw === "string" ? { src: raw } : raw || {};
      if (!item.src) return;
      const caption = item.caption || prettyName(item.src.split("/").pop());
      const isVideo = VID_EXT.test(item.src);
      const fig = document.createElement("figure");
      fig.className = "shot" + (isVideo ? " is-video" : "");
      fig.setAttribute("data-reveal", "");
      fig.style.setProperty("--rd", Math.min(i * 0.06, 0.3) + "s");

      if (isVideo) {
        const v = document.createElement("video");
        v.src = "assets/media/" + item.src;
        if (item.poster) v.poster = "assets/media/" + item.poster;
        v.muted = true;
        v.loop = true;
        v.playsInline = true;
        v.preload = "metadata";
        v.setAttribute("muted", "");
        v.setAttribute("playsinline", "");
        v.addEventListener("mouseenter", () => v.play().catch(() => {}));
        v.addEventListener("mouseleave", () => v.pause());
        fig.appendChild(v);
      } else {
        const img = document.createElement("img");
        img.src = "assets/media/" + item.src;
        img.alt = item.alt || "Comfort Yevu — " + caption;
        img.loading = i < 3 ? "eager" : "lazy";
        img.decoding = "async";
        img.addEventListener("error", () => fig.remove());
        fig.appendChild(img);
      }

      const cap = document.createElement("figcaption");
      cap.textContent = caption;
      fig.appendChild(cap);

      fig.tabIndex = 0;
      fig.setAttribute("role", "button");
      fig.setAttribute("aria-label", "Open " + caption);
      const open = () => openLightbox(fig, item, caption, isVideo);
      fig.addEventListener("click", open);
      fig.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          open();
        }
      });

      frag.appendChild(fig);
    });

    if (!frag.childNodes.length) return;
    const before = items.length;
    grid.appendChild(frag);
    grid.hidden = false;
    placeholder.hidden = before > 3; // keep frames on the wall while more memories are coming
    reveals();
  }

  /* --------------------------------------------------------- lightbox */
  let lastFocus = null;
  function openLightbox(sourceFig, item, caption, isVideo) {
    const lb = $("#lightbox");
    const content = $("#lightbox-content");
    if (!lb || !content) return;
    lastFocus = document.activeElement;
    content.innerHTML = "";
    if (isVideo) {
      const v = document.createElement("video");
      v.src = "assets/media/" + item.src;
      if (item.poster) v.poster = "assets/media/" + item.poster;
      v.controls = true;
      v.autoplay = true;
      v.playsInline = true;
      content.appendChild(v);
    } else {
      const img = document.createElement("img");
      img.src = item.full ? "assets/media/" + item.full
                          : sourceFig.querySelector("img").currentSrc || sourceFig.querySelector("img").src;
      img.alt = caption;
      content.appendChild(img);
    }
    lb.classList.add("is-open");
    document.body.style.overflow = "hidden";
    $("#lightbox-close").focus();
  }

  function closeLightbox() {
    const lb = $("#lightbox");
    if (!lb) return;
    lb.classList.remove("is-open");
    $("#lightbox-content").innerHTML = "";
    document.body.style.overflow = "";
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function lightbox() {
    const lb = $("#lightbox");
    if (!lb) return;
    $("#lightbox-close").addEventListener("click", closeLightbox);
    lb.addEventListener("click", (e) => {
      if (e.target === lb) closeLightbox();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && lb.classList.contains("is-open")) closeLightbox();
    });
  }

  async function gallery() {
    const manifest = await fetchManifest();
    if (manifest && manifest.length) renderGallery(manifest);
  }

  /* --------------------------------------------------------- confetti */
  function confetti() {
    const canvas = $("#confetti-canvas");
    const button = $("#celebrate-btn");
    if (!canvas || !button) return;
    const ctx = canvas.getContext("2d");
    let pieces = [];
    let raf = null;
    let dpr = 1;

    const palette = ["#0d3b40", "#2f7d76", "#a9cfc1", "#d8bc7e", "#b08a3e", "#e9b3a4", "#f6dcd4", "#fffdf8"];

    function size() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function burst(originX, originY, amount) {
      for (let i = 0; i < amount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 4 + Math.random() * 11;
        pieces.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 4,
          g: 0.16 + Math.random() * 0.1,
          drag: 0.982,
          w: 5 + Math.random() * 7,
          h: 8 + Math.random() * 10,
          rot: Math.random() * Math.PI,
          vr: (Math.random() - 0.5) * 0.3,
          color: palette[(Math.random() * palette.length) | 0],
          heart: Math.random() < 0.16,
          sway: Math.random() * Math.PI * 2,
          swaySpeed: 0.02 + Math.random() * 0.04,
          life: 0,
          ttl: 260 + Math.random() * 140,
        });
      }
      if (!raf) raf = requestAnimationFrame(tick);
    }

    function heart(x, y, s) {
      ctx.beginPath();
      ctx.moveTo(x, y + s * 0.3);
      ctx.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
      ctx.bezierCurveTo(x - s * 0.5, y + s * 0.62, x, y + s * 0.8, x, y + s);
      ctx.bezierCurveTo(x, y + s * 0.8, x + s * 0.5, y + s * 0.62, x + s * 0.5, y + s * 0.3);
      ctx.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.3);
      ctx.fill();
    }

    function tick() {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      pieces = pieces.filter((p) => p.life < p.ttl && p.y < window.innerHeight + 60);
      if (!pieces.length) {
        raf = null;
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        return;
      }
      for (const p of pieces) {
        p.life++;
        p.sway += p.swaySpeed;
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.g;
        p.x += p.vx + Math.sin(p.sway) * 0.7;
        p.y += p.vy;
        p.rot += p.vr;
        const fade = Math.min(1, (p.ttl - p.life) / 60);
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        if (p.heart) heart(0, 0, p.w * 0.7);
        else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      raf = requestAnimationFrame(tick);
    }

    size();
    window.addEventListener("resize", size);

    button.addEventListener("click", (e) => {
      const rect = button.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      burst(cx, cy, 170);
      // two side cannons for extra drama
      burst(window.innerWidth * 0.06, window.innerHeight * 0.72, 90);
      burst(window.innerWidth * 0.94, window.innerHeight * 0.72, 90);
      if (!reduceMotion) button.animate?.(
        [{ transform: "scale(1)" }, { transform: "scale(.96)" }, { transform: "scale(1)" }],
        { duration: 320, easing: "ease-out" }
      );
    });

    // A gentle welcome shower on the birthday itself (once per session).
    const isBirthday = new Date().getMonth() === 11 && new Date().getDate() === 13;
    if (isBirthday && !reduceMotion) {
      let done = false;
      try {
        done = sessionStorage.getItem("gɔmpɔ-confetti") === "1";
      } catch (_) {}
      if (!done) {
        setTimeout(() => burst(window.innerWidth / 2, window.innerHeight * 0.42, 130), 1800);
        try {
          sessionStorage.setItem("gɔmpɔ-confetti", "1");
        } catch (_) {}
      }
    }
  }

  /* ------------------------------------------------------------- boot */
  function boot() {
    petals();
    reveals();
    stickyBar();
    today();
    lightbox();
    gallery();
    confetti();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
