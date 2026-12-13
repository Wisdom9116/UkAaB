# 🎂 Happy Birthday, Comfort Yevu

A little birthday keepsake for **Comfort Yevu** — our dearest **Gɔmpɔ** — a water engineer in the making.

**Live page:** `https://wisdom9116.github.io/UkAaB/comfort-birthday/`

Everything is a plain static file: no build step, no dependencies, works on GitHub Pages,
Freehostia or any shared host. Just open the folder and it runs.

```
comfort-birthday/
├── index.html              ← the page (hero, portrait, letter, blessings, wish wall, gallery, timeline)
└── assets/
    ├── css/style.css       ← all styling
    ├── js/main.js          ← petals, reveal-on-scroll, gallery, confetti
    ├── fonts/              ← self-hosted (works offline, no Google Fonts)
    ├── img/                ← hero watercolour, og share card, favicon
    └── media/              ← her photos & videos go here  ← ← ←
        ├── 01-beach*.jpg   ← the beach photo (portrait, gallery thumb + full-size)
        └── manifest.json   ← list of what to show in the gallery
```

---

## 📸 Adding her photos & videos (the part Wisdom does)

### Easiest way — the manifest

1. Drop the files inside `comfort-birthday/assets/media/`.
2. Open `comfort-birthday/assets/media/manifest.json` and list them:

```json
{
  "items": [
    { "src": "01-beach-grid.jpg", "full": "01-beach.jpg", "alt": "Comfort in the waves", "caption": "Barefoot in the waves" },
    { "src": "02-graduation.jpg", "alt": "Comfort on graduation day", "caption": "The engineer" },
    { "src": "03-dancing.mp4", "poster": "03-dancing.jpg", "caption": "Birthday dancing" }
  ]
}
```

* `src` — file name inside `assets/media/`
* `alt` — what a screen reader says (important, please fill it in)
* `caption` — the little label on the photo; if left out, a nice name is made from the file name
* `poster` — optional still image shown before a video plays
* `full` — optional bigger file opened when a photo is clicked

Videos autoplay silently on hover and open with sound + controls when clicked.
Keep clips short (ideally under 20 MB) so the page stays fast on mobile data.

### Even easier — no JSON

Name the files `01-happy.jpg`, `02-family.jpg`, `03-dance.mp4`… and tell me;
I'll write the manifest for you. (The page only shows what the manifest lists,
so uploads are deliberate — nothing random ever appears.)

The three "coming soon" frames stay on the wall until there are more than three
items, so the page never looks empty while the collection grows.

---

## ✍️ Changing the words

| What | Where |
| --- | --- |
| Letter to Comfort | `index.html` → `<article class="letter">` |
| The framed beach portrait + caption | `index.html` → `<section class="portrait-section">` |
| Six blessings | `index.html` → `<div class="cards">` (`.card` blocks) |
| Wish wall notes | `index.html` → `<div class="wall">` (`.wish` blocks) |
| "Years ahead" timeline | `index.html` → `<ol class="timeline">` |
| Bottom quote | `index.html` → `<section class="moment">` |
| Share-card image | `assets/img/og-cover.jpg` (1200×630, now includes her photo) |

The wish-wall notes use placeholder names on purpose (brother, mum & dad, classmates…).
Swap them for the real people once everyone has sent their messages. Note: one note
spells the pet name "Ngɔmɔ" (a common variant) — change it to `Gɔmpɔ` if the family
spells it only one way.

## 📤 Publishing

The site deploys automatically from the `main` branch to GitHub Pages.
Merge this branch and the page is live at:

```
https://wisdom9116.github.io/UkAaB/comfort-birthday/
```

Send that link to the family group. 💛

---

### Made with
Fraunces, EB Garamond and Pinyon Script (all SIL Open Font License, self-hosted),
Manrope (OFL), hand-generated watercolour artwork, and a great deal of love.

**Happy birthday, Gɔmpɔ. May your life flow like water — persistent, generous, impossible to stop.**
