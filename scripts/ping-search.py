#!/usr/bin/env python3
"""
Tell search engines that the site changed.

    python3 scripts/ping-search.py

Uses IndexNow (one API call reaches Bing, DuckDuckGo, Yandex, Seznam and
Naver). Google is not part of IndexNow — it discovers changes through the
sitemap, which is why sitemap.xml is regenerated on every deploy.

The key file (indexnow-key.txt + <key>.txt) must be reachable at the site root;
the Pages workflow publishes it with the rest of the site.
"""
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOST = "wisdom9116.github.io"
SITE = "https://wisdom9116.github.io/UkAaB/"


def key():
    with open(os.path.join(ROOT, "indexnow-key.txt"), encoding="utf-8") as fh:
        return fh.read().strip()


def urls():
    path = os.path.join(ROOT, "sitemap.xml")
    if not os.path.exists(path):
        return [SITE]
    with open(path, encoding="utf-8") as fh:
        return re.findall(r"<loc>([^<]+)</loc>", fh.read())


def main():
    k = key()
    payload = {
        "host": HOST,
        "key": k,
        "keyLocation": f"{SITE}{k}.txt",
        "urlList": urls(),
    }
    body = json.dumps(payload).encode()
    req = urllib.request.Request(
        "https://api.indexnow.org/indexnow",
        data=body,
        headers={"Content-Type": "application/json; charset=utf-8"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            print(f"IndexNow: submitted {len(payload['urlList'])} URLs (HTTP {res.status})")
            return 0
    except Exception as exc:  # network blocked in CI sandbox is fine
        print(f"IndexNow submission failed: {type(exc).__name__}: {exc}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
