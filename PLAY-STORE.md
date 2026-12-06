# 🤖 Android app — Google Play

The Android app is **built and signed** by GitHub Actions, not by hand.
Every run produces two files in `downloads/`:

| File | What it's for |
| --- | --- |
| `ukaab-latest.aab` | **Upload this to Google Play** (Android App Bundle) |
| `ukaab-1.0.1.apk` | Install directly on a phone to test |
| `ukaab-latest.aab` / `.apk` | Always the newest build |

Download from the website: <https://wisdom9116.github.io/UkAaB/downloads/ukaab-1.0.1.apk>
(repo path: `downloads/`)

- **Package name:** `com.ukaab.tips`
- **Version:** 1.0.1 (versionCode 2)
- **Signed with:** `android-twa/upload-key.p12` (upload key, keep safe)
- **Certificate SHA-256:** `FF:C9:71:72:A0:6C:93:39:D3:99:FD:D6:4E:BD:CF:5F:B2:ED:01:DD:F1:87:B9:E0:64:94:73:2D:2A:5E:C6:06`
- **Type:** Trusted Web Activity — the app is the website in fullscreen, so one
  codebase updates both.

---

## Build a new version

GitHub → **Actions** → *Build Android app (AAB)* → **Run workflow**.

- `version_name` — what users see, e.g. `1.0.1`
- `version_code` — **must go up every upload** (2, 3, 4 …)

The workflow compiles, signs, and commits the new files into `downloads/`.

Changing a tip does **not** need a new build — tips live on the website, so the
app shows them immediately.

---

## Publish on Play (the only paid step)

1. Create a **Google Play Console** account — one-off **US$25**:
   <https://play.google.com/console/signup>
2. **Create app** → name `UkAaB — Football Tips`, language English, *App*,
   *Free*, accept the declarations.
3. **Testing → Internal testing → Create new release** → upload
   `downloads/ukaab-latest.aab`.
4. Paste the store listing from `android-twa/play/en-GB.json`:
   - short description (80 chars max)
   - full description
   - app icon: `assets/img/icon-512.png`
   - feature graphic (1024×500): make one in Canva with the hero image
   - screenshots: 2–8 phone screenshots of the site
5. **App content** questionnaire — the answers for this app:
   - Ads: **No**
   - In-app purchases: **No**
   - Data safety: **No data collected** (no accounts, no analytics, no ads SDK)
   - Target audience: **18+** (gambling-adjacent content)
   - Content rating: complete the questionnaire honestly — it will land at 18+
   - News app: **No**
   - COVID / health: **No**
   - Government: **No**
   - Financial features: **No** (no loans, crypto or banking)
6. **Privacy policy URL:** `https://wisdom9116.github.io/UkAaB/privacy.html`
7. Submit for review. First review typically takes 1–7 days.

Once approved, the listing lives at
`https://play.google.com/store/apps/details?id=com.ukaab.tips`.

---

## Reality check on Play + betting content

Google **does** allow football tipping and betting-odds apps, but it is strict:

- **No real-money gambling** in the app itself — this app only publishes
  predictions with links to nothing, so it stays on the "sports information"
  side of the line.
- The listing must be **18+** and must not encourage betting to minors.
- Include the responsible-gambling line in the description (already in
  `en-GB.json`).
- If Play asks for evidence of a gambling licence, that means they classified it
  as gambling — in that case re-submit describing it as *sports predictions and
  statistics*, and keep the odds presented as information, not as a betting service.
- Google may reject apps whose *only* content is affiliate links to bookmakers.
  This app has none.

There is a real chance of a rejection on the first attempt for a betting-adjacent
app. If that happens, send me the rejection email text and I'll fix the listing
wording and re-submit.

---

## The upload key — read this once

`android-twa/signing-key.base64.txt` is your **upload key**, and its password is
in `android-twa/signing-password.txt`. Because both live in this public repo,
anyone could technically sign an app claiming to be yours (Play would reject it,
because Play verifies the key registered to *your* console account).

**Before your first Play upload:**

1. Download `android-twa/upload-key.p12` and `android-twa/signing-password.txt`
   and keep them somewhere safe (password manager / offline drive).
2. Then remove the key material from the repo:

```bash
git rm android-twa/signing-key.base64.txt android-twa/upload-key.p12 \
       android-twa/upload-key.pem android-twa/signing-password.txt \
       android-twa/keystore.password.txt
git commit -m "chore: move signing key out of the repo"
git push
```

3. Add them back as **repository secrets** (Settings → Secrets and variables →
   Actions → New repository secret):

| Secret | Value |
| --- | --- |
| `SIGNING_KEY_BASE64` | contents of `signing-key.base64.txt` |
| `SIGNING_KEY_PASSWORD` | contents of `signing-password.txt` |

4. In `.github/workflows/android.yml`, replace the *Materialise signing keys*
   step with:

```yaml
      - name: Materialise signing keys
        working-directory: android-twa
        env:
          SIGNING_KEY_BASE64: ${{ secrets.SIGNING_KEY_BASE64 }}
          SIGNING_KEY_PASSWORD: ${{ secrets.SIGNING_KEY_PASSWORD }}
        run: |
          echo "$SIGNING_KEY_BASE64" | base64 -d > upload-key.p12
          echo "$SIGNING_KEY_PASSWORD" > signing-password.txt
```

**If you lose the upload key** you can still recover: Play Console →
*App integrity* → *App signing* → request an upload-key reset (a few days).

---

## If the app says "keeps stopping"

Version 1.0.0 crashed on launch: its splash screen tried to draw the adaptive
icon as a bitmap, which Android cannot do. **1.0.1 fixes it.** If you still see
the message:

1. Uninstall the old app first (the version code changed, so install over it — but
   if it is stuck, uninstall then reinstall).
2. Install `downloads/ukaab-1.0.1.apk`.
3. The app now falls back to your normal browser if the phone has no
   Chrome/Custom Tabs engine, instead of crashing.

## Why a Trusted Web Activity?

- One codebase: publishing a tip updates the website **and** the app instantly.
- The app stays tiny (~4 MB) and fast.
- Works offline through the same service worker as the PWA.
- Play treats it as a normal app; users get a normal install.

If you later want app-only screens (push notifications for new tips, a
"my bankroll" tracker), that's a bigger React Native / Kotlin job — tell me and
we'll scope it.

---

## Good to know

- Play requires a **new versionCode** for every upload — the workflow takes it as
  an input, so always bump it.
- The APK/AAB in `downloads/` are committed by the build bot; they are ~9 MB per
  release. If the repo gets heavy, tell me and I'll keep only the latest two.
- `.well-known/assetlinks.json` already contains your certificate fingerprint, so
  once the app is installed, links to the site open in the app without the
  browser bar.
