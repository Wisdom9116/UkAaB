# 🌐 Custom domain — `ukaabtips.com`

Your site is already live at **https://wisdom9116.github.io/UkAaB/**.
This guide moves it to **https://ukaabtips.com** and keeps the old address working.

Total time: ~10 minutes of clicking, then up to an hour of DNS propagation.

---

## Step 1 — Buy the domain (~$10–12 / year)

Buy from a registrar you can log into and edit DNS:

| Registrar | Why | Price |
| --- | --- | --- |
| **Cloudflare Registrar** | Cheapest renewal price, no upsells, excellent DNS | ~$10/yr |
| **Namecheap** | Simple UI, good support | ~$11/yr first year |
| **Porkbun** | Cheap, clean dashboard | ~$10/yr |
| GoDaddy / Hostinger | Fine, but pricier renewals & upsells | ~$15+/yr |

Search **`ukaabtips.com`** at the registrar — if the search page offers it for
registration it's yours to buy. (As of today the domain has no DNS at all, which
usually means it's free, but only the registrar can confirm.)

**Skip** any paid extras they offer: hosting, email, "website builder", premium DNS,
WHOIS privacy is usually included free (accept if it's free).

> Prefer `.com`. Avoid `.co`/`.xyz` for a tips site — people mistype them when
> sharing verbally.

---

## Step 2 — Add the DNS records

In your registrar's **DNS / Advanced DNS** panel, create these:

### For the bare domain (`ukaabtips.com`)

Four `A` records pointing at GitHub Pages:

| Type | Name / Host | Value |
| --- | --- | --- |
| A | `@` | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |

### For `www`

| Type | Name / Host | Value |
| --- | --- | --- |
| CNAME | `www` | `wisdom9116.github.io` |

Notes:
- Use the **CNAME target `wisdom9116.github.io`** — *not* `wisdom9116.github.io/UkAaB`.
- Delete any default "parking" / "coming soon" records the registrar added.
- If your registrar asks for a trailing dot, `wisdom9116.github.io.` is fine.

---

## Step 3 — Attach it to the repo

Open <https://github.com/Wisdom9116/UkAaB/settings/pages> and type
`ukaabtips.com` into **Custom domain** → **Save**.

Two ways to make the repo match:

**A. Send me one line.** Reply in the chat:
> *domain bought, set it up*

I run `scripts/set-domain.sh ukaabtips.com`, which commits the `CNAME` file and
rewrites every canonical / sitemap / robots URL. Done.

**B. Do it yourself.** In the repo root, create a file named exactly `CNAME`
(no extension) containing one line:

```
ukaabtips.com
```

Commit it to `main`. The Pages workflow redeploys automatically.

---

## Step 4 — Turn on HTTPS

Back in **Settings → Pages**, wait for the green *"DNS check successful"* message
(usually minutes, can take an hour), then tick **Enforce HTTPS**.

Your certificate is issued free by GitHub. Until it is ready the site still works
on `http://` and on the old `github.io` address.

---

## Verify

```bash
dig +short ukaabtips.com      # expect the four 185.199.10x.153 addresses
dig +short www.ukaabtips.com  # expect wisdom9116.github.io
curl -I https://ukaabtips.com # expect HTTP/2 200
```

Or just open **https://ukaabtips.com** in a phone browser on mobile data (not the
same Wi-Fi as your laptop) — that's the real test of what a stranger sees.

---

## What happens to the old address?

`https://wisdom9116.github.io/UkAaB/` keeps working and now **redirects** to the
custom domain, so anything you already shared still lands in the right place.

---

## Good to know

- **Don't** delete the `CNAME` file from the repo — Pages removes the custom domain if it disappears.
- Renewal is yearly. Turn on **auto-renew** at the registrar, or you'll lose the domain and a stranger can buy it.
- The domain is independent of the repo: if you ever rename the repo, the domain still works.
- Email forwarding (`you@ukaabtips.com`) usually costs extra — your Telegram channel is the better contact route anyway.

---

## ✅ Shortcut: "I bought a domain elsewhere"

If you get the domain from **any** registrar (Namecheap, Cloudflare, GoDaddy,
Hostinger, Freenom, a friend — anywhere), I can do the rest of the repo work for you.

**You do exactly two things:**

### 1. Point DNS at GitHub Pages

In that registrar's DNS panel:

| Type | Name | Value |
| --- | --- | --- |
| A | `@` (or blank) | `185.199.108.153` |
| A | `@` | `185.199.109.153` |
| A | `@` | `185.199.110.153` |
| A | `@` | `185.199.111.153` |
| CNAME | `www` | `wisdom9116.github.io` |

### 2. Add it in GitHub

<https://github.com/Wisdom9116/UkAaB/settings/pages> → **Custom domain** →
type your domain → **Save**.

**Then tell me the domain name.** I run:

```bash
./scripts/set-domain.sh yourdomain.com     # writes CNAME, rewrites every URL, pushes
./scripts/check-domain.sh yourdomain.com   # DNS + HTTPS + CNAME verification
```

Those two commands take about 30 seconds and are already tested against real
domains and multi-part endings (`.com`, `.co.uk`, `.ng`, …).

### Can't get into the registrar's DNS panel?

Some cheap domains come with a locked dashboard. Two ways out:

- **Easy:** ask the registrar's support to set the five records above (copy-paste the table).
- **Better:** move the domain's nameservers to Cloudflare (free plan). You keep the
  domain where it is, but get a clean DNS editor and free HTTPS management.

### What does not work

- A `CNAME` file alone is **not** enough — the domain must be registered and its DNS
  must point to GitHub. Nobody can fake that from the repo.
- Free "subdomain" services (e.g. `yourname.vercel.app`) don't point at GitHub Pages;
  the site would have to be redeployed there. Say the word and I'll port it.
