# 🔍 Getting found — UkAaB search plan

Goal: when someone searches **“ukaab”**, **“ukaab tips”** or **“UKaab football
tips”**, your site is the first result. Here is the honest version of how that
happens and what is already wired up.

---

## What was done to the site

| Change | Why it matters |
| --- | --- |
| `<title>`/description tuned per page, all include “UkAaB” + “tips” | The words in your title are the strongest ranking signal for your brand |
| **Crawlable tip text** (`assets/js/seo.js`) | The tips used to exist only after JavaScript ran; now every tip is also written as real HTML in `#static-tips` — Google indexes all 33 picks with team names, markets and results |
| **JSON-LD** `WebSite`, `Organization`, `WebPage`, `Dataset`, `FAQPage` | Tells Google what “UkAaB” *is*, that the tip record is data, and gives it Q&A snippets to quote |
| `ukaab-tips.html` — a page about the brand itself | The page that should rank for “what is ukaab”, “ukaab tips explained” |
| `og:url`, `twitter:title`, 1200×630 share card | Links look correct when shared on Telegram/WhatsApp/X, which drives the clicks that raise rankings |
| `robots.txt` with `Sitemap:` + per-bot allow rules | Explicit invitation to Googlebot, Bingbot, DuckDuckBot |
| `sitemap.xml` with `lastmod` on 7 URLs | Faster, more complete discovery |
| `404.html` set to `noindex` | Stops junk URLs diluting the domain |
| Home page “What is UkAaB?” block linking the brand page | Internal links pass authority to the page that must rank |
| Footer link “UkAaB tips” on every page | Every page strengthens the brand page |
| **31 per-fixture pages** — `tips/arsenal-v-inter/` etc. | The real traffic play: people search “Arsenal v Inter prediction”, not “football tips”. Each page has the pick, the reasoning, the odds and the result |
| `SportsEvent` + `Article` + `BreadcrumbList` + `FAQPage` per fixture | Puts each prediction in the running for rich results |
| `scripts/build-site.py` | Regenerates fixture pages + sitemap from `data/content.json` on every deploy — pages can never go stale |
| **IndexNow ping after every deploy** | One call notifies Bing, DuckDuckGo, Yandex, Naver of changed URLs. Verified running in CI |

---

## What is automated now

`.github/workflows/pages.yml` runs `scripts/build-site.py` before every deploy,
so publishing a tip through `/admin/` automatically:

1. rebuilds the per-fixture page for that match,
2. rewrites `sitemap.xml` with every fixture URL,
3. rebuilds `ukaab-sit‌e.zip` for shared hosting,
4. then pings IndexNow so Bing/DuckDuckGo recrawl.

You do not need to run anything by hand. To do it locally:
`python3 scripts/build-site.py` then `python3 scripts/ping-search.py`.

## The part only you can do (10 minutes, free)

Search engines need to be told the site exists. These are manual, one-time
submissions:

1. **Google Search Console** — <https://search.google.com/search-console>
   - Add property → *URL prefix* → `https://wisdom9116.github.io/UkAaB/`
   - Verify with the **HTML tag** method: Google gives you a
     `<meta name="google-site-verification" content="…" />` line — paste it in
     the `<head>` of `index.html` and tell me, or paste it here and I'll add it.
   - Then **Sitemaps → Add sitemap** → `sitemap.xml`
   - Then **URL inspection** → paste your homepage → *Request indexing*.
2. **Bing Webmaster Tools** — <https://www.bing.com/webmasters>
   (same idea; you can import directly from Search Console once it's verified)
3. **DuckDuckGo** uses Bing's index, so step 2 covers it.

That is the *only* way to guarantee Google knows about the site quickly.
Without it, discovery can take weeks.

---

## The uncomfortable truth about ranking #1

- **“ukaab tips” (unique, brand-like)** — you can realistically own this within
  a few weeks, because nobody else targets those exact words. This is where the
  work above pays off.
- **“football betting tips” (generic)** — you will not reach #1 on a brand-new
  `github.io` subdomain. That SERP is held by sites with years of authority and
  thousands of backlinks. Anyone promising otherwise is selling something.
- **The `github.io` address hurts you.** Google treats `*.github.io` as a
  shared hosting domain, and it is much weaker than a real domain. **A real
  domain (`ukaabtips.com`) is the single biggest available ranking upgrade** —
  it costs roughly $10/year, and `DOMAIN.md` has the switch procedure.

## What actually moves the needle from here

0. **Verify the site in Google Search Console** — the one step I cannot do for
   you (it needs your Google account). Everything else is ready and waiting.
1. **Post tips consistently.** Fresh, dated content on the same URL every day is
   the strongest signal you control. A site with 33 tips and no activity will
   sink; one with a new tip daily will climb.
2. **Get links from places that already talk football.** Telegram channels,
   football forums, Reddit threads (`r/SoccerBetting` rules permitting), tipster
   directories (e.g. betting-tips listings), and any site that will mention
   “UkAaB”. Ten real links from football pages beat a thousand spam links.
3. ~~Make each big match its own URL~~ — **done**: 31 fixture pages exist now,
   and new ones appear automatically whenever you publish a tip.
4. **Keep the record visible.** Searchers and Google both reward the
   transparency you already have; it is your differentiator against tipster
   spam.
5. **Don't buy links or use PBNs.** Google's spam systems will bury the site
   permanently, and it's the fastest way to lose the domain.

## Status log

- **2026-12-06** — Search Console verified (HTML tag in `index.html`).
  URL inspection: *“URL is on Google — Page is indexed”*, HTTPS valid,
  **Datasets: 1 valid item detected** (schema.org accepted).
- **2026-12-06** — Brand signals strengthened: “UkAaB Tips” moved to the front of
  the title, the H1 now names the brand, and an on-page FAQ answers “what does
  UkAaB mean” while disambiguating from the Indian clothing store *Ukaab*, the
  Punjabi song “Ukaab (Eagle)” and media accounts using similar names.

### Who currently ranks for “ukaab”

| Result | What it is | Threat |
| --- | --- | --- |
| ukaab.com | Indian clothing/shop site | **Same exact word** — the main competitor |
| “Ukaab (Eagle)” | Punjabi song on Gaana | Moderate (audio intent) |
| @ukaab_media | Instagram/TikTok media account | Moderate (social intent) |

None of them cover football, and none use the phrase “ukaab tips”. That phrase
is free — it is the one to own first, and the FAQ + fixture pages are aimed at
it.

### First real search result (2026-12-06)

Searching **"ukaab tips"** returned okaybat.com and pukatips.com — no UkAaB.
That is not an indexing failure, it is a **relevance/authority** failure: no page
on the web links to this site using the words “ukaab tips”, so Google treats the
phrase as unrelated and guesses at near-matches.

Response, all shipped:

- league + market link hubs on the home page (`tips.html?league=…`, `?market=…`)
- `feed.xml` RSS (30 items) advertised in `<head>`, `robots.txt` and the sitemap
- `assets/img/fixture-share.jpg` for sharing fixture pages
- **`PROMOTE.md`** — copy-paste posts for Telegram/Reddit/forums/directories

The remaining work is off-site: links and mentions. See `PROMOTE.md`.

## Realistic timeline

| When | Expect |
| --- | --- |
| Days 1–7 | Google discovers the site (after Search Console submission) |
| Weeks 2–6 | Ranking top 10 for “ukaab tips” / “UKaab” |
| Months 2–4 | First page for “ukaab football tips”, some long-tail fixture queries |
| Ongoing | Generic terms only after a real domain + consistent daily tips + inbound links |

I can check progress for you any time — just ask me to “check the Google
status” and I'll look up what's indexed.
