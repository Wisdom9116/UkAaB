# 🚨 Read this first — about `ukaab.com` on Freehostia

## What I found when I checked the domain

```
ukaab.com     → 2 IPs: 13.248.169.48, 76.223.54.146
               reverse DNS: awsglobalaccelerator.com
nameservers   → ns1.afternic.com, ns2.afternic.com
http://ukaab.com  → empty reply
https://ukaab.com → SSL handshake fails (no certificate)
```

**`ns1/ns2.afternic.com` is GoDaddy's domain-parking service.** `ukaab.com` is an
**already-registered domain that is for sale** (parked by its owner). It is not a
free domain, and Freehostia cannot give it to you — no hosting company can hand out
a domain it doesn't own.

So what happened in that panel is almost certainly one of these:

1. You created a **hosting account / "domain entry"** for `ukaab.com` inside your
   Freehostia plan. That only tells Freehostia *"if this domain ever points here,
   serve my files"* — it doesn't make you the owner, and DNS still points at Afternic.
2. Freehostia offered it as a **paid add-on** ("buy this domain") — that would cost
   the normal price, not free.

Either way: **do not build the site around `ukaab.com`.** You do not control its DNS,
so nothing you upload will ever appear there. If you paid anything for it, ask
Freehostia support for a refund.

---

## You DO get something free from Freehostia

Freehostia's free plan includes a **free subdomain** you actually control, usually:

- `ukaab.freehostia.com`
- or a short one from their list

Click **CREATE A SUBDOMAIN** in that same panel and take it. Then open
**Show Subdomains** and click your domain row to find:

- **Website root / htdocs** — where the files go
- **File Manager** — upload without FTP
- **FTP details** — host, username, password

That subdomain is a real, working address you own, at no cost.

---

## Deploying this site to Freehostia (10 minutes, no code)

1. Download **`ukaab-site.zip`** from the repo root
   (<https://github.com/Wisdom9116/UkAaB/raw/main/ukaab-site.zip>)
2. Freehostia panel → your subdomain → **File Manager**
3. Go into **`htdocs`** (or the folder shown as website root)
4. **Upload** `ukaab-site.zip`, then use **Extract** — so `index.html` sits directly
   in `htdocs/`, not inside a subfolder
5. Visit `http://yourname.freehostia.com` — the site should load
6. Install their free SSL certificate (usually one click: *SSL / HTTPS*), then tick
   "force HTTPS"

`.htaccess` is already included, so the 404 page and friendly links (`/tips`) work.

### Editing content after that

The admin panel still publishes to **GitHub**, and GitHub still publishes to
`wisdom9116.github.io/UkAaB`. Freehostia is a separate copy.

**Recommended (simplest):**

- **Storefront:** Freehostia (your own domain/subdomain)
- **Content source:** GitHub — keep using the admin panel, and whenever you publish,
  re-download `ukaab-site.zip` and re-upload it (2 minutes).

**Alternative:** have the Freehostia site read its data straight from GitHub:

```bash
python3 - <<'PY'
import re, io
p = "assets/js/content.js"
s = open(p).read()
s = s.replace(
  'fetch("data/content.json"',
  'fetch("https://raw.githubusercontent.com/Wisdom9116/UkAaB/main/data/content.json"'
)
open(p, "w").write(s)
PY
```

Then upload just that one file. Now pressing **Publish** in the admin panel updates
the Freehostia site within a minute — no re-uploading. (Ask me and I'll build a
one-click version of this.)

**Where I'd put it:** give the Freehostia copy a modern **custom subdomain** you
control instead — `ukaabtips.is-a.dev` or `ukaabtips.js.org` (both free, requested by
you, verified by GitHub). Then the site is at a name you own and can keep forever,
and moving to a paid `.com` later is one command for me.

---

## The honest comparison

| Option | Cost | Who owns it | Works today |
| --- | --- | --- | --- |
| `is.gd/ukaabtips` (short link) | free | is.gd | ✅ yes |
| `ukaab.freehostia.com` | free | Freehostia | after upload |
| `ukaabtips.js.org` | free | you (JS.ORG) | after approval |
| `ukaabtips.is-a.dev` | free | you | after approval |
| `ukaab.com` | **not free, not yours** | a domain investor | ❌ never, as-is |
| `ukaabtips.com` | ~$10/yr | you | after purchase |

Nobody can hand you a free `.com`. The closest free thing that is genuinely *yours*
is a developer subdomain (`js.org`, `is-a.dev`, `eu.org`), all of which work
perfectly with GitHub Pages — tell me which and I'll set it up.
