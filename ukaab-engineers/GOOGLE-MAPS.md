# 📍 Put Ukaab Engineers on Google Maps (24/7)

Google Maps listings come from **Google Business Profile**. Only the business owner
signed in to the Google account can create or claim one — Google verifies it with a
phone call, video or postcard, so it cannot be done from this repository. Everything
else is already done on the site (see below); this is your 15-minute checklist.

---

## What is already done on the website

| Done | Where |
| --- | --- |
| `LocalBusiness` structured data with **24/7 opening hours** | `index.html` `<head>` JSON-LD |
| Address markup: Accra, Greater Accra, Ghana + area served: Ghana | same JSON-LD |
| Visible "Open 24 hours a day, 7 days a week" badge with live **Open now** status | hero + top bar |
| "Open 24 hours, Monday to Sunday" + Google Maps link | `#contact` section |
| AI assistant now answers "are you open?" with 24/7 + Accra | `api/chat.js` |

Google reads the JSON-LD to confirm the website matches the listing (name, phone,
address, hours). That agreement is what makes verification and ranking easier.

---

## Copy-paste details for the Business Profile

Fill the form on <https://business.google.com> with exactly this, so it matches the site:

- **Business name:** `Ukaab Engineers`
  (use the real name only — no keywords like "Ukaab Engineers Construction Accra 24/7")
- **Primary category:** `General contractor` (or `Construction company`)
- **Additional categories:** `Plumber`, `Carpenter`, `Electrician`, `Metal fabricator`, `Website designer`
- **Website:** `https://ukaab-engineers.vercel.app/`
- **Primary phone:** `+233 24 334 5922`
- **Additional phones:** `+233 54 649 5846` (plumbing), `+233 54 390 6054` (steel bending),
  `+233 20 209 3415` / `+233 54 600 8949` (data science)
- **Email:** `yevuwisdom8@gmail.com`
- **Service area:** `Accra`, `Greater Accra` (and any other regions you actually travel to)
- **Opening hours:** **Open 24 hours**, every day (Mon–Sun). In the form choose
  *Open 24 hours* for each day — do not type 00:00–23:59 by hand.

**Description (900 char limit — paste this):**

> Ukaab Engineers is a building and digital services team based in Accra, Greater
> Accra, Ghana. We handle building construction, plumbing, carpentry, electrical work,
> POP and ceilings, steel bending and reinforcement, plus data science, websites and
> digital tools. We are available 24 hours a day, 7 days a week — call or WhatsApp any
> time and a member of the team will respond.

**Services to add** (Business Profile → Edit services): Building construction,
Plumbing, Carpentry, POP & ceilings, Electrical work, Steel bending, Data science,
Website development, Digital tools, AI-assisted solutions.

---

## Step by step

1. Sign in to the Google account you want to own the listing (the Gmail that already
   receives the Business Profile emails works).
2. Open <https://business.google.com> → **Add business**.
3. Search the name **Ukaab Engineers** first — if a listing already exists, click
   **Claim** instead of creating a second one. Never create a duplicate.
4. Enter the name, then choose **Service business** (you travel to customers) — this
   avoids needing a public street address. If you do have a shop/yard that customers
   visit, use **Storefront** and enter the full street address, then check the marker
   on the map.
5. Add the service area **Accra** and the phone/website above.
6. Under **Hours**, select **Open 24 hours** for Monday–Sunday.
7. **Verify** when prompted. In Ghana you'll normally get one of:
   - a **video recording** of your premises/tools/vehicle with your face in it,
   - a **phone call or SMS code** to +233 24 334 5922,
   - a **postcard** with a PIN (takes 1–2 weeks).
8. Once verified, open <https://www.google.com/maps> and search
   `Ukaab Engineers Accra` — your pin with the **Open 24 hours** badge and website
   link will show there.

---

## After it is live

1. Copy the Google Maps **share link** of the listing and send it over — I'll swap the
   generic Maps search link in `#contact` and the JSON-LD for your exact place link,
   and add a "Review us on Google" button to the site.
2. Validate the site: <https://search.google.com/test/rich-results> →
   `https://ukaab-engineers.vercel.app/` should report **LocalBusiness** with opening
   hours detected. Also check <https://search.google.com/search-console> → URL
   inspection → *Request indexing*.
3. Add 5–10 real photos (building work, plumbing job, steel bending, team) and ask a
   few genuine customers for reviews — Google ranks verified, reviewed profiles far
   higher than empty ones. Do not buy or incentivise reviews.

---

## Before you claim it: make sure 24/7 is true

Google can suspend a profile whose hours are wrong, and customers will call at 2 a.m.
If someone will genuinely answer the phone or WhatsApp around the clock — which is what
the site now states — go ahead. If 24/7 only applies to WhatsApp replies, say so in the
description and still set the hours, but be ready to answer. To change the claim later,
edit these in one place:

- `index.html` → the `LocalBusiness` JSON-LD `openingHoursSpecification`
- `index.html` → `.hero-hours` and `.contact-hours` lines
- `api/chat.js` → the `KNOWLEDGE` sentence about 24/7
- this file's copy-paste block

---

## Fixing the Google AI Overview for "ukaab engineer"

When you type **ukaab engineer** on Google, the AI Overview currently answers with the UK
Accreditation and Certification Board (UKAAB) and an unrelated Ghanaian firm, **AUKA
Engineering** — because Google has no evidence yet that *Ukaab Engineers* is the team of
professionals behind that phrase. The site now gives Google that evidence:

| Added | Where |
| --- | --- |
| Title/description/OG now say "Ukaab Engineer — Engineers in Accra, Ghana" | `index.html` `<head>` |
| Hero copy names the team: "our people are Ukaab Engineers" | hero `<p>` |
| **FAQ section** "What is a Ukaab engineer?" with the four specialists and their numbers | `#faq` on the homepage |
| `FAQPage`, `WebSite`, `LocalBusiness.employee` + `knowsAbout` + `hasOfferCatalog` JSON-LD | `index.html` |
| `Person` + `ProfilePage` JSON-LD for each specialist ("job title") | `card*.html` |
| Visible **Availability: Open 24 hours, 7 days a week** on every business card | `card*.html` |
| `llms.txt` brand fact sheet + AI crawlers allowed in `robots.txt` | `/llms.txt`, `/robots.txt` |
| Sitemap lists the FAQ and all four card pages | `sitemap.xml` |

### What only you can do (10 minutes — this is what changes the AI Overview)

Google's AI Overview is built from **Google's index + Business Profile + other sites**, not
from your HTML alone. In order of impact:

1. **Create the Google Business Profile** (see above). A verified profile named
   *Ukaab Engineers* with category *General contractor* and 24/7 hours is the single
   strongest signal that makes Google say "Ukaab Engineers, Accra" instead of UKAAB.
2. **Google Search Console** — <https://search.google.com/search-console> → add
   `https://ukaab-engineers.vercel.app/` → **URL inspection** → *Request indexing* for
   `/` and `/card.html`. Then run <https://search.google.com/test/rich-results> on the
   homepage; it should list **LocalBusiness, FAQPage** with no errors.
3. **Bing Webmaster Tools** — <https://www.bing.com/webmasters>; its index also feeds
   ChatGPT search. Submit `https://ukaab-engineers.vercel.app/sitemap.xml`.
4. **Put the name on other sites you control** — the UkAaB tips site, your GitHub profile,
   Facebook/Instagram/LinkedIn/TikTok bios, YouTube channel, and any directory (Ghana
   business directories, Yelp, LinkedIn company page). Every independent mention of
   "Ukaab Engineers" + "Accra" + "24/7" strengthens the entity in Google's Knowledge Graph.
5. **Ask customers to mention the name** in reviews: "I called Ukaab Engineers at 11pm and
   they answered" — reviews are read by the AI Overview.
6. **Wait for recrawl.** After you publish these files (commit + push → Vercel deploys),
   Google re-crawls in days to a few weeks. Nothing changes instantly.

You cannot edit Google's AI Overview text directly — no one can. The fix is to make the
evidence on the page, the Business Profile and reputable mentions agree that **Ukaab
Engineer = Ukaab Engineers, Accra, Ghana, 24/7**.

---

## Google Ads — "Describe what makes your business unique" (3000 char limit)

Paste this into the box (1,343 characters):

> Ukaab Engineers is a team of engineers and skilled professionals based in Accra, Greater Accra, Ghana, available 24 hours a day, 7 days a week — including weekends and holidays.
>
> What makes us different:
> • One team, many trades — building construction from foundation to finishing, plumbing, carpentry, electrical work, POP and ceilings, and steel bending and reinforcement, plus data science, websites, digital tools and AI-assisted solutions for your business.
> • Direct access to the person doing the work. Each service is led by a named specialist you can call or WhatsApp yourself: Francis Atsigah (Building Construction, 024 334 5922), Ebenezer Yevu (Plumbing, 054 649 5846), Émile Chèche Agbeve (Steel Bending, 054 390 6054) and Wisdom Yevu (Data Science & Digital Solutions, 020 209 3415 / 054 600 8949). No middlemen, no call centre.
> • Real people, any hour. Call or WhatsApp at 2 p.m. or 2 a.m. and a member of the team answers.
> • One team for the physical and the digital — we can build your space and then build your website, so you don't have to coordinate several contractors.
> • Straight answers on cost and time. Send a short project brief and we will tell you what the job takes, what it costs and how long it will take.
> • Based in Accra and serving customers across Ghana.
>
> Official website: https://ukaab-engineers.vercel.app/

**Shorter version (237 chars)** if the field rejects the long one:

> Ukaab Engineers — engineers and skilled professionals in Accra, Ghana. Building construction, plumbing, carpentry, electrical work, POP ceilings, steel bending, data science and websites. Call or WhatsApp any time: we are available 24/7.

Google Ads notes:
- This box is read by **Google's AI to build your campaign** (ad copy, keywords, audience) — it is not shown to customers word for word, so sentences about what makes you different are fine here.
- Anything you put in Google Ads must match the site; it now does (24/7, Accra, the four specialists).
- For the **ad headlines/descriptions** later, keep the name exact ("Ukaab Engineers") and the promise real — Google can disapprove ads that overpromise or use phone numbers that don't match the website.
- When asked for the **final URL**, use `https://ukaab-engineers.vercel.app/`.
