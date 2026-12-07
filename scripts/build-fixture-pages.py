#!/usr/bin/env python3
"""
Build one static, SEO-focused page per fixture.

    python3 scripts/build-fixture-pages.py

Reads data/content.json (the same file the admin panel writes) and writes:

    tips/<home>-v-<away>/index.html     a real page per match
    tips/index.html                     an index of every fixture page

These pages exist so UkAaB can rank for "<team> v <team> prediction" and
"<team> v <team> betting tips", which is where the search traffic actually is.
They are plain HTML — no app.js — so they work with JavaScript off and are
crawlable in one hop from the sitemap.

Wire this into the deploy workflow (or run it after publishing tips) so the
pages never drift from the published data.
"""

import html
import json
import os
import re
import shutil
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://wisdom9116.github.io/UkAaB/"
OUT = os.path.join(ROOT, "tips")

BRAND = "UkAaB"

MARKET_EXPLAIN = {
    "Match Result (1X2)": "the 90-minute result (home win, draw or away win)",
    "Double Chance": "two of the three 90-minute outcomes",
    "Over / Under 1.5 Goals": "whether the match finishes with more or fewer than 1.5 goals",
    "Over / Under 2.5 Goals": "whether the match finishes with more or fewer than 2.5 goals",
    "Over / Under 3.5 Goals": "whether the match finishes with more or fewer than 3.5 goals",
    "Both Teams To Score": "whether both sides find the net",
    "Asian Handicap": "a handicap line where a level result can be refunded",
    "European Handicap": "a handicap applied to the starting score",
    "Draw No Bet": "your stake back if the match is drawn",
    "Correct Score": "the exact final scoreline",
    "Anytime Goalscorer": "whether a named player scores at any point",
    "Half-Time Result": "the result at half-time only",
    "Total Corners": "the combined number of corners",
    "Team Total Goals": "how many goals one team scores",
}


def esc(value):
    return html.escape("" if value is None else str(value), quote=True)


def slugify(text):
    return re.sub(r"[^a-z0-9]+", "-", str(text).lower()).strip("-")


def fmt_long(iso):
    try:
        d = datetime.fromisoformat(iso)
    except Exception:
        return iso or ""
    return d.strftime("%A %d %B %Y, %H:%M").replace(" 0", " ")


def fmt_short(iso):
    try:
        d = datetime.fromisoformat(iso)
    except Exception:
        return iso or ""
    return d.strftime("%a %d %b %Y")


def money_line(tip):
    odds = float(tip.get("odds") or 0)
    stake = float(tip.get("stake") or 0)
    status = (tip.get("status") or "").lower()
    if status == "won":
        return "Won", f"+{stake * (odds - 1):.2f}u profit"
    if status == "lost":
        return "Lost", f"−{stake:.2f}u"
    if status in ("void", "push"):
        return "Void", "stake returned"
    return "Upcoming", f"{stake:.1f}u staked at {odds:.2f}"


def outcome_sentence(tip):
    status = (tip.get("status") or "").lower()
    score = tip.get("resultScore")
    sel = tip.get("selection")
    if status == "won":
        return (
            f"<strong>{esc(sel)} landed</strong>"
            + (f" — the match finished {esc(score)}." if score else ".")
            + " The pick is on the public record as a win."
        )
    if status == "lost":
        return (
            f"<strong>{esc(sel)} lost</strong>"
            + (f" — the match finished {esc(score)}." if score else ".")
            + " It stays published: UkAaB does not delete losers."
        )
    if status in ("void", "push"):
        return f"<strong>{esc(sel)} was void</strong> and the stake was returned."
    return (
        f"<strong>{esc(sel)}</strong> is the pick. Kick-off is {esc(fmt_long(tip.get('kickoff')))}."
    )


def build_tipster(tip, tipsters):
    handle = tip.get("tipster")
    for t in tipsters:
        if t.get("handle") == handle:
            return t
    return {"name": BRAND, "handle": handle or "ukaab", "avatar": "⚽"}


def page(tip, tipsters, all_tips, same_fixture):
    home, away = tip["homeTeam"], tip["awayTeam"]
    league = tip.get("league") or "Football"
    market = tip.get("market") or ""
    selection = tip.get("selection") or ""
    odds = float(tip.get("odds") or 0)
    stake = float(tip.get("stake") or 0)
    conf = int(tip.get("confidence") or 0)
    analysis = tip.get("analysis") or ""
    kickoff_iso = tip.get("kickoff") or ""
    author = build_tipster(tip, tipsters)
    status_label, money = money_line(tip)
    explain = MARKET_EXPLAIN.get(market, "the selected betting market")

    slug = slugify(f"{home} v {away}")
    title = f"{home} v {away} Prediction &amp; Betting Tips — {selection} | {BRAND}"
    desc = (
        f"{home} v {away} ({league}) prediction from {BRAND}: {selection} at "
        f"{odds:.2f} in the {market} market. Kick-off {fmt_short(kickoff_iso)}. "
        f"Free tip, published before kick-off, with the running record attached."
    )
    web_url = SITE + "tips/" + slug + "/"
    fixture_id = SITE + "tips/" + slug + "/#fixture"

    # ---- schema.org ----
    sports_event = {
        "@type": "SportsEvent",
        "@id": fixture_id,
        "name": f"{home} v {away}",
        "startDate": kickoff_iso,
        "eventStatus": "https://schema.org/EventScheduled",
        "eventAttendanceMode": "https://schema.org/OfflineEventAttendanceMode",
        "sport": "Association football",
        "location": {
            "@type": "Place",
            "name": f"{home} home ground",
            "address": {"@type": "PostalAddress", "addressCountry": "GB"},
        },
        "competitor": [
            {"@type": "SportsTeam", "name": home},
            {"@type": "SportsTeam", "name": away},
        ],
        "organizer": {"@type": "SportsOrganization", "name": league},
    }
    article = {
        "@type": "Article",
        "@id": web_url + "#article",
        "headline": f"{home} v {away} prediction: {selection}",
        "description": desc,
        "url": web_url,
        "inLanguage": "en",
        "datePublished": kickoff_iso or None,
        "dateModified": kickoff_iso or None,
        "author": {
            "@type": "Person",
            "name": author.get("name") or BRAND,
            "alternateName": "@" + str(author.get("handle") or "ukaab"),
        },
        "publisher": {"@type": "Organization", "name": BRAND, "url": SITE},
        "about": {"@id": fixture_id},
        "image": SITE + "assets/img/og-ukaab.png",
        "isPartOf": {"@type": "WebSite", "name": BRAND, "url": SITE},
    }
    breadcrumb = {
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Home", "item": SITE},
            {"@type": "ListItem", "position": 2, "name": "Football tips", "item": SITE + "tips.html"},
            {"@type": "ListItem", "position": 3, "name": "Fixtures", "item": SITE + "tips/"},
            {"@type": "ListItem", "position": 4, "name": f"{home} v {away}", "item": web_url},
        ],
    }
    graph = [sports_event, article, breadcrumb]
    if same_fixture:
        faq = {
            "@type": "FAQPage",
            "mainEntity": [
                {
                    "@type": "Question",
                    "name": f"What is the {BRAND} prediction for {home} v {away}?",
                    "acceptedAnswer": {
                        "@type": "Answer",
                        "text": f"{selection} at decimal odds {odds:.2f} in the {market} market ({explain}).",
                    },
                },
                {
                    "@type": "Question",
                    "name": f"When does {home} v {away} kick off?",
                    "acceptedAnswer": {
                        "@type": "Answer",
                        "text": f"{fmt_long(kickoff_iso)} ({league}).",
                    },
                },
                {
                    "@type": "Question",
                    "name": f"How did the {BRAND} tip do?",
                    "acceptedAnswer": {"@type": "Answer", "text": f"{status_label}: {money}."},
                },
            ],
        }
        graph.append(faq)

    # ---- related fixtures ----
    related = []
    for other in all_tips:
        if other is tip:
            continue
        if other.get("league") == league or {other.get("homeTeam"), other.get("awayTeam")} & {home, away}:
            related.append(other)
    related = related[:4]

    related_html = "".join(
        f'<li><a href="../{slugify(str(r["homeTeam"]) + " v " + str(r["awayTeam"]))}/">'
        f'{esc(r["homeTeam"])} v {esc(r["awayTeam"])}</a> — {esc(r["selection"])} '
        f'<span class="muted">({esc(r["league"])}, {esc(fmt_short(r.get("kickoff")))})</span></li>'
        for r in related
    ) or "<li>More fixtures are added through the week.</li>"

    jsonld = json.dumps({"@context": "https://schema.org", "@graph": graph}, indent=1)
    jsonld = jsonld.replace("</", "<\\/")

    badge_class = {"Won": "won", "Lost": "lost", "Void": "void"}.get(status_label, "up")

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{title}</title>
  <meta name="description" content="{esc(desc)}" />
  <meta name="theme-color" content="#04070c" />
  <link rel="canonical" href="{web_url}" />
  <meta property="og:url" content="{web_url}" />
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="{BRAND}" />
  <meta property="og:title" content="{esc(home)} v {esc(away)} — {esc(selection)} | {BRAND}" />
  <meta property="og:description" content="{esc(desc)}" />
  <meta property="og:image" content="{SITE}assets/img/og-ukaab.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="{esc(home)} v {esc(away)} — {esc(selection)} | {BRAND}" />
  <meta name="twitter:image" content="{SITE}assets/img/og-ukaab.png" />
  <link rel="icon" type="image/png" sizes="32x32" href="../../assets/img/favicon-32.png" />
  <link rel="apple-touch-icon" href="../../assets/img/apple-touch-icon.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Sora:wght@600;700;800&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="../../assets/css/style.css" />
  <style>
    .fx {{ max-width: 760px; margin: 0 auto; padding: 28px 18px 70px; }}
    .fx .crumbs {{ font-size: 12px; color: var(--muted, #8195a8); margin-bottom: 18px; }}
    .fx .crumbs a {{ color: inherit; }}
    .fx h1 {{ font-family: Sora, sans-serif; font-size: clamp(26px, 5vw, 40px); line-height: 1.15; margin: 6px 0 10px; }}
    .fx .sub {{ color: var(--muted, #9fb3c8); font-size: 15px; margin-bottom: 22px; }}
    .fx .panel {{ background: #0a1119; border: 1px solid #16202b; border-radius: 16px; padding: 20px; margin-bottom: 18px; }}
    .fx .pick {{ font-size: 20px; font-weight: 800; color: #3ddc84; margin: 4px 0 8px; }}
    .fx .row {{ display: flex; gap: 26px; flex-wrap: wrap; margin-top: 14px; }}
    .fx .row div {{ font-size: 13px; color: var(--muted, #9fb3c8); }}
    .fx .row b {{ display: block; font-size: 19px; color: #fff; font-family: Sora, sans-serif; }}
    .fx .badge {{ display: inline-block; font-size: 11px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; padding: 5px 10px; border-radius: 999px; }}
    .fx .badge.won {{ background: rgba(61,220,132,.15); color: #3ddc84; border: 1px solid rgba(61,220,132,.4); }}
    .fx .badge.lost {{ background: rgba(255,92,92,.13); color: #ff7b7b; border: 1px solid rgba(255,92,92,.4); }}
    .fx .badge.up {{ background: rgba(120,170,255,.13); color: #8ab6ff; border: 1px solid rgba(120,170,255,.35); }}
    .fx .badge.void {{ background: rgba(200,200,200,.12); color: #c9d3dc; border: 1px solid rgba(200,200,200,.3); }}
    .fx h2 {{ font-family: Sora, sans-serif; font-size: 19px; margin: 26px 0 10px; }}
    .fx p, .fx li {{ color: #c3d0dc; font-size: 15px; line-height: 1.65; }}
    .fx .muted {{ color: #8195a8; }}
    .fx .cta {{ display: inline-block; margin: 8px 8px 0 0; padding: 12px 18px; border-radius: 12px; font-weight: 700; font-size: 14px; text-decoration: none; }}
    .fx .cta.p {{ background: #3ddc84; color: #04150c; }}
    .fx .cta.g {{ border: 1px solid #2a3a4a; color: #dbe6ef; }}
    .fx nav.related ul {{ padding-left: 18px; }}
    .fx .disc {{ font-size: 12px; color: #6d8092; margin-top: 34px; border-top: 1px solid #16202b; padding-top: 14px; }}
  </style>
  <script type="application/ld+json">
{jsonld}
  </script>
</head>
<body>
  <div class="fx">
    <div class="crumbs">
      <a href="../../index.html">Home</a> ›
      <a href="../../tips.html">Football tips</a> ›
      <a href="../">Fixtures</a> ›
      {esc(home)} v {esc(away)}
    </div>

    <span class="badge {badge_class}">{esc(status_label)}</span>
    <h1>{esc(home)} v {esc(away)} prediction</h1>
    <p class="sub">
      {esc(league)} · kick-off {esc(fmt_long(kickoff_iso))} ·
      tip by {esc(author.get("name") or BRAND)}
    </p>

    <div class="panel">
      <div class="muted" style="font-size:12px;text-transform:uppercase;letter-spacing:.08em">
        {BRAND} pick — {esc(market)}
      </div>
      <div class="pick">{esc(selection)}</div>
      <div class="row">
        <div>Decimal odds<b>{odds:.2f}</b></div>
        <div>Stake<b>{stake:.1f}u</b></div>
        <div>Confidence<b>{conf}/5</b></div>
        <div>{"Result" if status_label != "Upcoming" else "At stake"}<b>{esc(money)}</b></div>
      </div>
    </div>

    <h2>Why this is the pick</h2>
    <p>{esc(analysis) or "The full reasoning is published with the tip on the UkAaB feed."}</p>

    <h2>What the tip was</h2>
    <p>
      {outcome_sentence(tip)} A {esc(market)} bet is {esc(explain)}. Staking
      {stake:.1f}u means {stake:.1f}% of a bankroll at the 1u = 1% rule UkAaB
      publishes with every tip, so a win returns {stake * odds:.2f}u and a loss
      costs {stake:.2f}u.
    </p>

    <h2>How this fits the record</h2>
    <p>
      Every {BRAND} tip is published before kick-off and settled against the real
      final score, then left on the site — winners and losers. This fixture is one
      line in that record.
      <a href="../../results.html">See every settled tip and the running ROI</a>.
    </p>

    <p>
      <a class="cta p" href="../../tips.html">Today's football tips →</a>
      <a class="cta g" href="../../results.html">Full record</a>
      <a class="cta g" href="https://t.me/ukaabtips" rel="me noopener" target="_blank">Telegram</a>
    </p>

    <nav class="related">
      <h2>More {esc(league)} and related fixtures</h2>
      <ul>{related_html}</ul>
    </nav>

    <p class="disc">
      <strong>18+</strong> — {BRAND} publishes football predictions and statistics for
      information. It is not a bookmaker and does not accept bets. Odds quoted are
      decimal and were available when the tip was published. Never stake money you
      cannot afford to lose. <a href="../../about.html">How the tips are picked</a> ·
      <a href="../../privacy.html">Privacy</a>.
    </p>
  </div>
</body>
</html>
"""


def index_page(entries):
    rows = "".join(
        f'<li><a href="./{slug}/">{esc(title)}</a> '
        f'<span class="muted">— {esc(league)}, {esc(when)}</span></li>'
        for slug, title, league, when in entries
    )
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Football Fixture Predictions &amp; Betting Tips — {BRAND}</title>
  <meta name="description" content="Every football fixture UkAaB has published a tip for, with the pick, the odds and the result. Browse predictions by match." />
  <meta name="theme-color" content="#04070c" />
  <link rel="canonical" href="{SITE}tips/" />
  <meta property="og:url" content="{SITE}tips/" />
  <meta property="og:title" content="Football Fixture Predictions &amp; Betting Tips — {BRAND}" />
  <meta property="og:image" content="{SITE}assets/img/og-ukaab.png" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="icon" type="image/png" sizes="32x32" href="../assets/img/favicon-32.png" />
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Sora:wght@600;700;800&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="../assets/css/style.css" />
  <style>
    .fx {{ max-width: 780px; margin: 0 auto; padding: 30px 18px 70px; }}
    .fx h1 {{ font-family: Sora, sans-serif; font-size: clamp(26px,5vw,38px); }}
    .fx ul {{ padding-left: 18px; }}
    .fx li {{ margin: 9px 0; font-size: 15px; color: #c3d0dc; }}
    .fx a {{ color: #8ab6ff; }}
    .fx .muted {{ color: #8195a8; }}
  </style>
</head>
<body>
  <div class="fx">
    <p><a href="../index.html">← {BRAND} home</a></p>
    <h1>Football fixture predictions</h1>
    <p class="muted">
      One page per match UkAaB has covered, with the pick, the reasoning, the odds
      and how it settled.
    </p>
    <ul>{rows}</ul>
  </div>
</body>
</html>
"""


def main():
    with open(os.path.join(ROOT, "data", "content.json"), encoding="utf-8") as fh:
        content = json.load(fh)

    tips = content.get("tips") or []
    tipsters = content.get("tipsters") or []

    # group tips by fixture slug so a re-used fixture keeps one page
    groups = {}
    for tip in tips:
        slug = slugify(f"{tip.get('homeTeam')} v {tip.get('awayTeam')}")
        groups.setdefault(slug, []).append(tip)

    # for duplicate fixtures keep the newest kick-off as the page's main tip
    groups = {
        k: sorted(v, key=lambda t: t.get("kickoff") or "", reverse=True)
        for k, v in groups.items()
    }

    if os.path.isdir(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT, exist_ok=True)

    entries = []
    for slug, group in groups.items():
        tip = group[0]
        other = [t for k, v in groups.items() if k != slug for t in v]
        target = os.path.join(OUT, slug)
        os.makedirs(target, exist_ok=True)
        html_doc = page(tip, tipsters, other, same_fixture=True)
        with open(os.path.join(target, "index.html"), "w", encoding="utf-8") as fh:
            fh.write(html_doc)
        entries.append(
            (
                slug,
                f"{tip['homeTeam']} v {tip['awayTeam']}",
                tip.get("league") or "",
                fmt_short(tip.get("kickoff")),
            )
        )

    entries.sort(key=lambda e: e[3], reverse=True)
    with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as fh:
        fh.write(index_page(entries))

    print(f"built {len(entries)} fixture pages + tips/index.html")
    return entries


if __name__ == "__main__":
    main()
