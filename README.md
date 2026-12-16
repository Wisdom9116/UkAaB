# ⚽ UkAaB — Football Betting Tips

A fast, static football tipping site: publish predictions before kick-off, settle them
against the final score, and let the site calculate the public hit rate, profit and ROI
from the full tip history.

**Live site:** https://wisdom9116.github.io/UkAaB/
**Short share link (free):** https://is.gd/ukaabtips — see [SHARE.md](SHARE.md)

---

## ✍️ Editing the site (admin panel — no code)

Everything you publish lives in **`data/content.json`**. You never have to touch it
by hand: open the admin panel and use the forms.

**Panel URL:** https://wisdom9116.github.io/UkAaB/admin/

### One-time sign-in

The panel publishes by committing to GitHub, so it needs permission once:

1. Open <https://github.com/settings/personal-access-tokens/new>
2. **Repository access** → *Only select repositories* → `Wisdom9116/UkAaB`
3. **Permissions → Repository permissions → Contents → Read and write**
4. Generate the token, copy it, paste it into the panel and press **Save token & sign in**

The token is stored only in that browser (`localStorage`). Press **Sign out** on a
shared device to remove it.

**If **Publish** ever says “Resource not accessible by personal access token”**, the
token went read-only or expired. Nothing is lost — the panel shows a red bar with the
one-tap fix, and the full walkthrough is at
<https://wisdom9116.github.io/UkAaB/ADMIN-TOKEN.html>.

### Daily use

| What you want to do | Where |
| --- | --- |
| Add a tip | **New tip** tab → fill the form → *Save tip* → **Publish changes** |
| Settle a tip | **Tips** tab → *Edit* → set status **won/lost/void** + final score → *Save* → **Publish** |
| Fix odds or analysis | **Tips** tab → *Edit* → change → **Publish** |
| Change your bio / Telegram / Instagram | **Site & profile** tab → **Publish** |
| Add a guest tipster | **Tipsters** tab |
| Backup | **Backup** tab → *Download content.json* |

**Publish changes** commits `data/content.json`; GitHub Pages then redeploys in
about a minute. The header shows *Unsaved changes* until you publish.

> Anything with status **won / lost / void** counts as settled and feeds ROI,
> hit-rate and the leaderboard. **Upcoming** tips never affect the numbers.

### Manual editing (optional)

`data/content.json` is plain JSON — edit it on GitHub
(`data/content.json` → pencil icon → *Commit changes*) if you prefer.
`data/tips.js` is only an offline fallback (e.g. double-clicking `index.html`);
the live site always reads `content.json`.

## Tips by hand (optional)

The admin panel is the normal way. If you prefer text, `data/content.json` holds
the same data in JSON:

```json
{
  "tipster": "ukaab",
  "league": "Premier League",
  "homeTeam": "Arsenal",
  "awayTeam": "Chelsea",
  "kickoff": "2026-12-19T17:30:00",
  "market": "Over / Under 2.5 Goals",
  "selection": "Over 2.5 goals",
  "odds": 1.9,
  "stake": 2,
  "confidence": 4,
  "bookmaker": "Bet365",
  "analysis": "Short case for the bet.",
  "status": "pending",
  "resultScore": null
}
```

Commit that change and GitHub Pages redeploys in ~1 minute.

### Site settings

All of it is editable from the **Site & profile** tab in the admin panel:

- `brand` / `tagline` / `heroNote` — your name and strapline
- `telegram`, `instagram`, `x`, `email` — contact links (blank = hidden)
- `heroBio` — the bio shown on the About page

---

## How the maths works

| Outcome | Profit |
| ------- | ------ |
| won     | `stake × (odds − 1)` |
| lost    | `−stake` |
| void    | `0` |

- **Hit rate** = wins ÷ settled bets
- **Profit** = sum of the profit column (units)
- **ROI** = profit ÷ total staked on settled bets

Pending tips never affect the numbers. Nothing is compounding, so the record is a
flat-stake track record you can check line by line.

---

## Pages

| File | What it shows |
| ---- | ------------- |
| `index.html` | Hero, track-record stats, upcoming tips, latest results, top tipsters |
| `tips.html` | Full searchable / filterable tip feed |
| `results.html` | Every settled tip, scoring rules, running profit curve |
| `leaderboard.html` | Tipsters ranked by ROI on settled bets |
| `about.html` | Method, staking, honest expectations, responsible gambling |
| `404.html` | Friendly not-found page |

## Project structure

```
index.html, tips.html, results.html, leaderboard.html, about.html, 404.html
assets/css/style.css     design system
assets/js/app.js         rendering, stats, filters, profit curve
assets/img/hero-stadium.jpg
data/tips.js             ← all content lives here
.github/workflows/pages.yml  auto-deploy to GitHub Pages
archive/                 old prototype (unused, kept for reference)
```

## Running locally

No build step, no dependencies. Either open `index.html` directly, or serve the
folder so relative paths behave exactly like production:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Deployment

Deployment is handled by `.github/workflows/pages.yml`, which publishes the
repository root to GitHub Pages on every push to `main`.

**One-time switch-on (30 seconds):**

1. Open <https://github.com/Wisdom9116/UkAaB/settings/pages>
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Open the **Actions** tab and re-run the *Deploy site to GitHub Pages*
   workflow (or just push any change).

The site then lives at **https://wisdom9116.github.io/UkAaB/** and redeploys
automatically every time you push to `main`.

## Enabling the live URL (one click, owner only)

GitHub only lets the repository owner switch on Pages, so this is the one manual
step. It takes about 30 seconds:

1. Open <https://github.com/Wisdom9116/UkAaB/settings/pages>
2. Under **Build and deployment → Source**, pick **GitHub Actions**.
3. Go to the **Actions** tab → *Deploy site to GitHub Pages* → **Re-run all jobs**.

Your site is then public at **https://wisdom9116.github.io/UkAaB/** and every
future push to `main` redeploys it automatically.

## Hosting on Freehostia (or any shared host)

`ukaab-site.zip` contains the entire site ready to upload; `.htaccess` handles 404s,
friendly URLs and HTTPS redirects. Full instructions, plus an important warning about
`ukaab.com`, are in **[FREEHOSTIA.md](FREEHOSTIA.md)**.

If you update the content, re-download the zip (or point `assets/js/content.js` at the
raw GitHub URL) — details in that file.

## Custom domain

Target: **https://ukaabtips.com** — full step-by-step in **[DOMAIN.md](DOMAIN.md)**.

Short version: buy the domain, point DNS at GitHub Pages
(`A` records `185.199.108–111.153`, `www` CNAME → `wisdom9116.github.io`), then either
run

```bash
./scripts/set-domain.sh ukaabtips.com
```

or add a `CNAME` file containing just the domain. Finish with
**Settings → Pages → Enforce HTTPS**.

## 🔑 Security

One item needs you: the Android upload key is currently committed to this public
repo. **Read [`SECURITY.md`](SECURITY.md)** — it is a 15-minute, free fix and the
steps are written out.

## 🧰 UkAaB Hub (separate app, same repo)

`ukaab-hub/` is a second, unrelated product: a Ghana-focused marketplace connecting
physical-task workers with clients, with an owner backend and email-verified signup.

- Static page: <https://wisdom9116.github.io/UkAaB/ukaab-hub/>
- Serverless app: <https://ukaab-hub.vercel.app/> (Supabase Postgres + edge function)
- Status, wiring and the one owner step (admin password hash): [`ukaab-hub/README-HANDOFF.md`](ukaab-hub/README-HANDOFF.md)

## Responsible gambling

18+. Tips are opinions, not financial advice or guarantees. Never stake more than
you can afford to lose. If gambling is causing harm, contact your national support
service — in the UK, [BeGambleAware](https://www.begambleaware.org).

## 📱 The app (PWA)

The site doubles as an installable app — no app store, no fees, works on Android,
iPhone, Windows, Mac and Linux.

- **Android / Chrome:** menu → *Install app* (or the "Install UkAaB" button on the home page)
- **iPhone / iPad:** Safari → Share → *Add to Home Screen*
- **Desktop:** install icon in the address bar

Once installed it opens fullscreen with the ⚽ icon, has its own app shortcuts
(Tips / Results / Leaderboard on long-press), and works offline — tips you already
loaded stay readable with no signal.

| File | Purpose |
| --- | --- |
| `manifest.webmanifest` | app name, icons, colours, shortcuts |
| `sw.js` | service worker: offline cache, network-first for tips |
| `assets/js/pwa.js` | install button + iOS instructions + update prompt |
| `assets/img/icon-*.png` | app icons (192 / 512 / maskable / apple-touch) |

### Android app (Google Play)

A signed Android App Bundle is built by GitHub Actions and published to
`downloads/`. Upload `downloads/ukaab-latest.aab` to Play (one-off US$25 account).
Full guide, store listing text and the key-handling checklist:
**[PLAY-STORE.md](PLAY-STORE.md)**.

Test on a phone right now:
<https://wisdom9116.github.io/UkAaB/downloads/ukaab-1.0.0.apk>

### Publishing to an app store (optional, costs money)

- **Google Play:** ~$25 one-off. Wrap with [PWABuilder](https://pwabuilder.com) or
  [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap) (Trusted Web Activity),
  then upload the generated `.aab`.
- **Apple App Store:** $99/year, and Apple rejects thin wrappers — not worth it for
  this. iPhone users install via Safari → *Add to Home Screen* instead.
- **Amazon / Huawei / Samsung** stores have their own free-ish programmes.

The PWA covers every platform for free, which is why it is the default here.

---

## Other apps in this repository

**`agent-clone/`** — a standalone AI assistant web app (Express + vanilla JS,
streaming answers, saved chats). See [agent-clone/README.md](agent-clone/README.md)
to run it locally or deploy it to Vercel.
