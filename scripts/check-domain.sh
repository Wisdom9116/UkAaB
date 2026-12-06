#!/usr/bin/env bash
# =========================================================
# UkAaB — verify a custom domain is wired correctly
# ---------------------------------------------------------
# Usage:
#   ./scripts/check-domain.sh ukaabtips.com
#
# Checks, in order:
#   1. DNS: does the bare domain resolve to GitHub Pages?
#   2. DNS: does www point at wisdom9116.github.io?
#   3. HTTP/HTTPS: does the site answer, and where does it redirect?
#   4. Repo: is the CNAME file present and correct?
# =========================================================
set -uo pipefail

cd "$(dirname "$0")/.."

DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
  echo "Usage: $0 <domain>   e.g.  $0 ukaabtips.com" >&2
  exit 1
fi
DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN%%/*}"; DOMAIN="${DOMAIN,,}"

GH_PAGES_IPS="185.199.108.153 185.199.109.153 185.199.110.153 185.199.111.153"
ok()   { printf '  \033[32m✓\033[0m %s\n' "$*"; }
bad()  { printf '  \033[31m✗\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }

echo "Checking $DOMAIN"
echo

# ---------- 1. apex DNS ----------
echo "1. DNS for the bare domain"
FOUND=""
if command -v dig >/dev/null 2>&1; then
  FOUND="$(dig +short A "$DOMAIN" 2>/dev/null | tr '\n' ' ')"
else
  FOUND="$(python3 - "$DOMAIN" <<'PY'
import socket, sys
try:
    print(" ".join(sorted({i[4][0] for i in socket.getaddrinfo(sys.argv[1], None)})))
except Exception:
    print("")
PY
)"
fi
FOUND="$(echo "$FOUND" | xargs)"
if [ -z "$FOUND" ]; then
  bad "no A record yet — DNS not set, or still propagating (can take up to an hour)"
else
  MISSING=0
  for ip in $GH_PAGES_IPS; do
    case " $FOUND " in *" $ip "*) ;; *) MISSING=$((MISSING+1));; esac
  done
  if [ "$MISSING" -eq 0 ]; then
    ok "resolves to all four GitHub Pages IPs"
  else
    warn "resolves to: $FOUND"
    warn "$MISSING of the four GitHub IPs missing (185.199.108-111.153)"
  fi
fi
echo

# ---------- 2. www DNS ----------
echo "2. DNS for www.$DOMAIN"
WWW=""
if command -v dig >/dev/null 2>&1; then
  WWW="$(dig +short CNAME "www.$DOMAIN" 2>/dev/null | head -n1)"
fi
if [ -z "$WWW" ]; then
  WWW="$(python3 - "www.$DOMAIN" <<'PY'
import socket, sys
try:
    print(socket.getfqdn(sys.argv[1]) if False else sorted({i[4][0] for i in socket.getaddrinfo(sys.argv[1], None)})[0])
except Exception:
    print("")
PY
)"
fi
if [ -z "$WWW" ]; then
  bad "www does not resolve — add CNAME www → wisdom9116.github.io"
else
  ok "www resolves ($WWW)"
fi
echo

# ---------- 3. HTTP ----------
echo "3. Web response"
code_https="$(curl -s -o /dev/null -m 20 -w '%{http_code}' "https://$DOMAIN/" 2>/dev/null || true)"
if [ "$code_https" = "200" ]; then
  ok "https://$DOMAIN/ → 200"
elif [ "$code_https" = "000" ]; then
  warn "https not answering yet (certificate may still be issuing; check Enforce HTTPS in Settings → Pages)"
  code_http="$(curl -s -o /dev/null -m 20 -w '%{http_code}' "http://$DOMAIN/" 2>/dev/null || true)"
  [ "$code_http" = "200" ] && ok "http://$DOMAIN/ → 200 (HTTPS pending)" || bad "neither http nor https answered"
else
  warn "https://$DOMAIN/ → $code_https"
fi
echo

# ---------- 4. repo ----------
echo "4. Repository"
if [ -f CNAME ]; then
  CURRENT="$(tr -d '[:space:]' < CNAME)"
  if [ "$CURRENT" = "$DOMAIN" ]; then
    ok "CNAME file = $CURRENT"
  else
    warn "CNAME file says '$CURRENT' — run ./scripts/set-domain.sh $DOMAIN"
  fi
else
  bad "no CNAME file — run ./scripts/set-domain.sh $DOMAIN"
fi
echo
echo "Done."
