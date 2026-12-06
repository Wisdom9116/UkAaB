# 📊 UkAaB presentation

**Google Slides:** https://docs.google.com/presentation/d/1hCt1f3X3ixFoO2c8w4pmdXCnKBTvUBGABfctTihJpm0/edit

A 9-slide deck telling the UkAaB story: what the product is, what has already
been built, what it costs, and what happens next.

| # | Slide | Point |
| --- | --- | --- |
| 1 | Cover | Eagle mark + UkAaB TIPS lockup (`assets/img/deck-cover.png`) |
| 2 | One-page site, live today | Public URL, short link, pages, £0 hosting |
| 3 | The product promise | Pre-kick-off, settled, losers stay, ROI computed |
| 4 | Android app | TWA + PWA, signed AAB, APK, 1.0.1 crash fix |
| 5 | Search: indexed | Search Console verified, schema.org, 31 fixture pages, sitemap |
| 6 | Content engine | Admin → pages → videos, all automatic |
| 7 | What it costs | $0 to run, only the $25 Play fee |
| 8 | What we need next | Indexing, daily posts, links, optional domain |
| 9 | The record | 33 tips · 60% · +7.51u · +23.7% ROI (`deck-stats.png`) |

## Style

Matches the site: `#04070B` background, pitch-green `#3DDC84` accents,
Sora headings, Plus Jakarta Sans body, 16:9.

## Regenerating the artwork

```bash
python3 - <<'PY'
# (the two PNGs are committed; this is how they were made)
# cover: 2400x1350 · stats: 1600x900
PY
```

The images live at `assets/img/deck-cover.png` and `assets/img/deck-stats.png`.
