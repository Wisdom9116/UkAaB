#!/usr/bin/env bash
# =========================================================
# UkAaB — point the site at a custom domain
# ---------------------------------------------------------
# Usage:
#   ./scripts/set-domain.sh ukaabtips.com
#
# What it does (all committed + pushed for you):
#   1. writes the `CNAME` file GitHub Pages reads
#   2. swaps the old host in canonical / og:url tags in every .html
#   3. rewrites sitemap.xml and robots.txt
# =========================================================
set -euo pipefail

# Optional: skip the git commit/push (used for testing)
NO_PUSH="${NO_PUSH:-0}"

cd "$(dirname "$0")/.."

NEW="${1:-}"
if [ -z "$NEW" ]; then
  echo "Usage: $0 <domain>        e.g.  $0 ukaabtips.com" >&2
  exit 1
fi

# strip protocol / trailing slash / path
NEW="${NEW#http://}"; NEW="${NEW#https://}"
NEW="${NEW%%/*}"
NEW="${NEW,,}"                      # lowercase
if ! [[ "$NEW" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]]; then
  echo "That does not look like a domain: $NEW" >&2
  exit 1
fi

# figure out what we are replacing
OLD="wisdom9116.github.io/UkAaB"
if [ -f sitemap.xml ]; then
  PREV="$(grep -oE 'https://[^<]+' sitemap.xml | head -n1 | sed -E 's#https://##; s#/$##')"
  if [ -n "${PREV:-}" ]; then OLD="$PREV"; fi
fi

echo "→ switching  $OLD  →  $NEW"

echo "$NEW" > CNAME

for f in *.html; do
  [ -e "$f" ] || continue
  sed -i.bak \
    -e "s#https://${OLD}#https://${NEW}#g" \
    -e "s#https://${NEW}/index.html#https://${NEW}/#g" \
    "$f"
  rm -f "$f.bak"
done

if [ -f sitemap.xml ]; then
  sed -i.bak -e "s#https://${OLD}#https://${NEW}#g" -e "s#https://${NEW}/index.html#https://${NEW}/#g" sitemap.xml
  rm -f sitemap.xml.bak
fi

cat > robots.txt <<EOF
User-agent: *
Allow: /
Disallow: /admin/
Sitemap: https://${NEW}/sitemap.xml
EOF

# let app.js know the canonical base (used for absolute links if ever needed)
echo "domain set: $NEW"

if [ "$NO_PUSH" = "1" ]; then
  echo "(NO_PUSH=1 — files written, nothing committed)"
  exit 0
fi

git add -A
git -c user.name="${GIT_AUTHOR_NAME:-UkAaB}" \
    -c user.email="${GIT_AUTHOR_EMAIL:-site@ukaabtips.com}" \
    commit -q -m "site: switch custom domain to $NEW" || echo "(nothing new to commit)"
git push origin HEAD:main

echo
echo "✅ Pushed. Now finish the DNS side (see DOMAIN.md):"
echo "   • apex A    185.199.108.153 / .109.153 / .110.153 / .111.153"
echo "   • www CNAME wisdom9116.github.io"
echo "   Then Settings → Pages → Enforce HTTPS."
