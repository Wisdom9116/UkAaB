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
        ├── 02-family-mirror*.jpg  ← mirror selfie with her brother
        ├── 03-sisters*.jpg        ← with her younger sister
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

## 🧭 Top navigation

- **Brand** (left): Comfort · Gɔmpɔ — returns to the top
- **Contribute tab**: a small gold tab **fixed to the bottom-right corner**, visible at
  every scroll position on every device. It steps aside only while the gift section
  itself fills the screen (so it never covers the card it points to), then returns.

## 💛 Gifts & contributions

The **Gift** section (`#gift`) shows her Mobile Money number **0553 588 151**
(MTN, Comfort Yevu) with a one-tap copy button and a `tel:` shortcut.

### Switching on Flutterwave card payments

Flutterwave needs a merchant account — the keys can't be invented here. Two options:

1. **Payment link (recommended, no code).**
   In your Flutterwave dashboard: *Store / Payment Links → New link*, set it up
   for GHS, then paste the URL into `assets/js/gift.js`:

   ```js
   flutterwaveLink: "https://flutterwave.com/pay/comfort-birthday",
   ```

   The "Pay with card" button unlocks automatically, and guests pay in their own
   currency on Flutterwave's secure page.

2. **Inline checkout on the page.** Fill in `publicKey` **and** `txRef` in the
   same CONFIG block. ⚠️ Only ever put a **public** key in this file — a secret
   key here would be readable by every visitor. Amounts should be confirmed by a
   backend; on a static page guests simply choose their amount on Flutterwave.

Until either is configured, the button stays politely disabled and the card
tells guests that mobile money works everywhere in Ghana and is instant.

### Also in the gift section

| Feature | What it does |
| --- | --- |
| Quick amounts | GH₵ 50 / 100 / 200 / 500 / Other chips; the chosen amount is echoed back |
| WhatsApp | "Tell her on WhatsApp" opens a pre-written birthday thank-you to her number |
| Share | Share the page on WhatsApp, or via the phone's native share sheet |
| QR code | A framed QR (`assets/img/page-qr.png`) to print or let guests scan — regenerated with `python3 -c` + `qrcode`, points at the live URL |

## ✍️ Guestbook (wishes from visitors)

Under the wish wall, guests can sign her card: name + wish. Each wish is saved
**on that guest's own device** (`localStorage`) and sent to Comfort with one tap
via WhatsApp. There is no server on a static site, so nothing is silently
collected — guests choose to send. Wishes you sign appear in the list with a
"Send again" link.

If you'd rather have a *shared* wall where every wish appears for everyone, that
needs a hosted backend (e.g. Supabase, which is connected to this workspace) —
say the word and it can be wired in.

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
