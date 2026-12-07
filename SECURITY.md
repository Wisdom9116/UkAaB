# 🔑 Security — read this once

Short, factual, no lectures. Each item is something **only the owner can fix**,
because it needs a login the agent does not have.

---

## 1. The Android upload key is in the repo (most urgent)

**What is exposed:** `android-twa/` contains a *complete* signed-app identity:

| File | What it is |
| --- | --- |
| `android-twa/upload-key.p12` | the private upload key (PKCS#12) |
| `android-twa/signing-key.base64.txt` | the same key, base64 |
| `android-twa/signing-password.txt` | its password, in plain text |
| `android-twa/keystore.password.txt` | keystore password, plain text |

The repo is public, so anyone can download that key and publish an update to
`com.ukaab.tips` — or a look-alike app that Play will treat as yours.

**Why it happened:** the build workflow needs the key during the run, so it was
committed. That is a shortcut, not a requirement: GitHub Actions can hold it as a
secret instead.

**The fix — 15 minutes, free, and the app keeps working:**

1. **Download the key now**, before anything else:
   `android-twa/upload-key.p12` and the contents of `android-twa/signing-password.txt`.
   Keep them somewhere private (not GitHub, not this repo).
2. **In Play Console**, if the app is not uploaded yet this is easy: *Setup →
   App integrity → Upload key certificate → Request upload key reset*. Google
   will ask for the new certificate (below) and then Play re-signs every future
   upload with its own app-signing key, so the old leaked key stops mattering
   for new installs.
3. **Rotate to a new upload key** on your own machine:
   ```bash
   keytool -genkeypair -v -keystore upload-key.p12 -storetype PKCS12 \
     -alias ukaab-upload -keyalg RSA -keysize 2048 -validity 10000 \
     -dname "CN=UkAaB, O=UkAaB, C=GH"
   ```
   (choose a strong password when prompted)
4. **Store it as GitHub secrets** — repo → *Settings → Secrets and variables →
   Actions → New repository secret*:
   - `ANDROID_SIGNING_KEY_BASE64` = `base64 -w0 upload-key.p12`
   - `ANDROID_KEYSTORE_PASSWORD` = the password you chose
   - `ANDROID_KEY_ALIAS` = `ukaab-upload`
5. **Then delete the files from the repo.** The workflow in
   `PLAY-STORE.md` already reads the key from those secrets; the temporary
   `git rm` list is written out there.
6. **Bump the version and rebuild** (Actions → *Build Android app (AAB)*,
   `version_name` 1.0.2, `version_code` 3). The new APK's certificate fingerprint
   must then replace the one in `.well-known/assetlinks.json`, or Android App
   Links stop opening the app. Ask in chat and that swap is a one-line commit.

> Deleting the key from git does **not** un-leak it — the history is public.
> That is why step 2 (Play reset) comes first, and why the new key must be
> different from the old one.

---

## 2. The admin panel token (already handled in the UI)

The panel's fine-grained token lives only in the browser where you pasted it —
never in this repo. If a device is lost: <https://github.com/settings/personal-access-tokens>
→ the token → **Delete**, then make a new one with **Contents: Read and write**
on `Wisdom9116/UkAaB` and paste it into the panel again.
Guide: <https://wisdom9116.github.io/UkAaB/ADMIN-TOKEN.html>

---

## 3. UkAaB Hub secrets (Supabase + Vercel)

These are stored where they belong — Supabase project secrets and Vercel
environment variables, not in git. Two things to know:

- The **owner admin password** for the Hub is whatever you set in
  `ADMIN_PASSWORD_HASH`. Nobody else can read it; if you have forgotten it,
  generate a new hash (command in `ukaab-hub/README-HANDOFF.md`) and replace it
  in both places.
- `SUPABASE_SERVICE_ROLE_KEY` bypasses all database rules. It is server-side
  only; never paste it into the Hub's HTML or into chat.

---

## 4. What is intentionally public

`data/content.json`, the tips, the results, the download files and the source of
this site. Publishing them is the point of the site. No personal data is in
there beyond the brand name and the `@ukaabtips` handle.
