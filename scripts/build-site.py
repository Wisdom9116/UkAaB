#!/usr/bin/env python3
"""
Regenerate everything that is derived from data/content.json:

    python3 scripts/build-site.py

  • tips/<home>-v-<away>/index.html   per-fixture SEO pages
  • sitemap.xml                       all pages, with lastmod
  • ukaab-site.zip                    upload-ready copy for shared hosting

Run this after publishing tips, or let the Pages workflow do it for you —
.github/workflows/pages.yml calls it on every deploy.
"""
import json
import os
import re
import subprocess
import sys
from datetime import date, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = "https://wisdom9116.github.io/UkAaB/"

STATIC_URLS = [
    ("", "1.0", "daily"),
    ("tips.html", "0.9", "daily"),
    ("results.html", "0.9", "daily"),
    ("tips/", "0.8", "daily"),
    ("feed.xml", "0.5", "daily"),
    ("ukaab-tips.html", "0.8", "weekly"),
    ("leaderboard.html", "0.7", "weekly"),
    ("about.html", "0.6", "monthly"),
    ("links.html", "0.5", "monthly"),
    ("ukaab-hub/", "0.4", "monthly"),
    ("privacy.html", "0.3", "yearly"),
]


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", str(text).lower()).strip("-")


def build_sitemap():
    with open(os.path.join(ROOT, "data", "content.json"), encoding="utf-8") as fh:
        tips = json.load(fh).get("tips") or []

    fixtures = sorted({slug(f"{t['homeTeam']} v {t['awayTeam']}") for t in tips})
    today = date.today().isoformat()

    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for path, pri, freq in STATIC_URLS:
        out.append(
            f"  <url><loc>{SITE}{path}</loc><lastmod>{today}</lastmod>"
            f"<changefreq>{freq}</changefreq><priority>{pri}</priority></url>"
        )
    for fx in fixtures:
        out.append(
            f"  <url><loc>{SITE}tips/{fx}/</loc><lastmod>{today}</lastmod>"
            f"<changefreq>weekly</changefreq><priority>0.6</priority></url>"
        )
    out.append("</urlset>")
    with open(os.path.join(ROOT, "sitemap.xml"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(out) + "\n")
    return len(fixtures)


def build_fixtures():
    script = os.path.join(ROOT, "scripts", "build-fixture-pages.py")
    subprocess.run([sys.executable, script], check=True)


def build_feed():
    """RSS feed — gives aggregators and Google News-style crawlers a clean signal."""
    import html as _html

    with open(os.path.join(ROOT, "data", "content.json"), encoding="utf-8") as fh:
        content = json.load(fh)
    tips = sorted(
        content.get("tips") or [], key=lambda t: t.get("kickoff") or "", reverse=True
    )[:30]

    items = []
    for t in tips:
        link = f"{SITE}tips/{slug(str(t['homeTeam']) + ' v ' + str(t['awayTeam']))}/"
        title = f"{t['homeTeam']} v {t['awayTeam']} — {t.get('selection')}"
        desc = (
            f"{t.get('league')} · {t.get('market')} at {t.get('odds')} · "
            f"stake {t.get('stake')}u. {t.get('analysis') or ''}"
        )
        items.append(
            "    <item>\n"
            f"      <title>{_html.escape(title)}</title>\n"
            f"      <link>{link}</link>\n"
            f"      <guid isPermaLink=\"true\">{link}</guid>\n"
            f"      <pubDate>{pub_date(t.get('kickoff'))}</pubDate>\n"
            f"      <description>{_html.escape(desc)}</description>\n"
            "    </item>"
        )

    doc = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n'
        "  <channel>\n"
        "    <title>UkAaB — Football Betting Tips</title>\n"
        f"    <link>{SITE}</link>\n"
        "    <description>Free football betting tips published before kick-off, settled against the final score.</description>\n"
        "    <language>en</language>\n"
        f"    <atom:link href=\"{SITE}feed.xml\" rel=\"self\" type=\"application/rss+xml\" />\n"
        + "\n".join(items)
        + "\n  </channel>\n</rss>\n"
    )
    with open(os.path.join(ROOT, "feed.xml"), "w", encoding="utf-8") as fh:
        fh.write(doc)
    return len(items)


def pub_date(value):
    from email.utils import format_datetime
    try:
        return format_datetime(datetime.fromisoformat(value))
    except Exception:
        return format_datetime(datetime.now())


def build_zip():
    """Optional: refresh the shared-hosting bundle if zip exists or is requested."""
    target = os.path.join(ROOT, "ukaab-site.zip")
    items = [
        "index.html", "tips.html", "results.html", "leaderboard.html",
        "about.html", "privacy.html", "ukaab-tips.html", "404.html",
        "robots.txt", "sitemap.xml", ".htaccess", "manifest.webmanifest",
        "sw.js", "assets", "data", "tips", "admin", ".well-known", "downloads",
        # link-in-bio page, the Hub app, and the admin token help page — these are
        # reachable from the site, so the copy-on-a-host bundle must include them
        "links.html", "ADMIN-TOKEN.html", "ukaab-hub/index.html",
    ]
    if os.path.exists(target):
        os.remove(target)
    try:
        subprocess.run(["zip", "-qr", target, *items], cwd=ROOT, check=True)
    except (subprocess.CalledProcessError, FileNotFoundError):
        print("zip skipped (zip not installed)")
        return False
    return True


def main():
    build_fixtures()
    count = build_sitemap()
    items = build_feed()
    zipped = build_zip()
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    print(f"[{stamp}] {count} fixture pages, sitemap, {items}-item feed, zip: {zipped}")


if __name__ == "__main__":
    main()
