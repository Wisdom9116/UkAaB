# ⚽ UkAaB — Football Betting Tips

A fast, static football tipping site: publish predictions before kick-off, settle them
against the final score, and let the site calculate the public hit rate, profit and ROI
from the full tip history.

**Live site:** https://wisdom9116.github.io/UkAaB/

---

## Publishing a new tip (the only thing you need to do)

All content lives in one file: **`data/tips.js`**.

1. Open `data/tips.js`.
2. Copy an existing block inside `window.TIPS = [ ... ]`.
3. Edit it:

```js
{
  tipster: "ukaab",                          // a handle from window.TIPSTERS
  league: "Premier League",
  homeTeam: "Arsenal",
  awayTeam: "Chelsea",
  kickoff: "2026-12-19T17:30:00",            // shown exactly as written
  market: "Over / Under 2.5 Goals",          // pick from window.MARKETS
  selection: "Over 2.5 goals",
  odds: 1.90,                                // decimal odds
  stake: 2,                                  // units (1u = 1% bankroll)
  confidence: 4,                             // 1–5
  bookmaker: "Bet365",
  analysis: "One or two sentences explaining the angle.",
  status: "pending",                         // pending | won | lost | void
  resultScore: null,                         // e.g. "2-1" once settled
},
```

4. Commit and push (or edit straight on GitHub):

```bash
git add data/tips.js
git commit -m "tips: Arsenal v Chelsea over 2.5"
git push origin main
```

GitHub Pages rebuilds automatically — the site is live again in about a minute.

### Settling a tip

Change `status` to `"won"`, `"lost"` or `"void"` and add the final score to
`resultScore`. Profit, ROI, the leaderboard and the profit curve all recalculate
themselves on the next page load.

### Site settings

Top of `data/tips.js`:

- `window.SITE.brand` / `tagline` / `heroNote` — your name and strapline
- `window.SITE.email`, `.telegram`, `.instagram`, `.x` — contact links (blank = hidden)
- `window.TIPSTERS` — add a guest tipster profile
- `window.MARKETS` — the market list used in the tips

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

## Custom domain (optional)

Buy a domain (e.g. `ukaabtips.com`), then in **Settings → Pages → Custom domain**
enter it and add the DNS records GitHub shows you. Finally add a `CNAME` file to
the repo root containing just the domain name. HTTPS is a single checkbox.

## Responsible gambling

18+. Tips are opinions, not financial advice or guarantees. Never stake more than
you can afford to lose. If gambling is causing harm, contact your national support
service — in the UK, [BeGambleAware](https://www.begambleaware.org).
