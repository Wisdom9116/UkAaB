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
    ("ukaab-tips.html", "0.8", "weekly"),
    ("leaderboard.html", "0.7", "weekly"),
    ("about.html", "0.6", "monthly"),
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


def build_zip():
    """Optional: refresh the shared-hosting bundle if zip exists or is requested."""
    target = os.path.join(ROOT, "ukaab-site.zip")
    items = [
        "index.html", "tips.html", "results.html", "leaderboard.html",
        "about.html", "privacy.html", "ukaab-tips.html", "404.html",
        "robots.txt", "sitemap.xml", ".htaccess", "manifest.webmanifest",
        "sw.js", "assets", "data", "tips", "admin", ".well-known", "downloads",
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
    zipped = build_zip()
    stamp = datetime.now().strftime("%Y-%m-%d %H:%M")
    print(f"[{stamp}] {count} fixture pages, sitemap rebuilt, zip: {zipped}")


if __name__ == "__main__":
    main()
