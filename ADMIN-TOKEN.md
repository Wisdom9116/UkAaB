# Fixing “Publish failed: Resource not accessible by personal access token”

That message means GitHub accepted your token for **reading** but refused the
**write** — a commit to `data/content.json`. Nothing was lost: the panel keeps
your unsaved edits on screen and the site still has the last published version.

The cause is always one of these three, in order of likelihood:

| Cause | What you see | Fix |
| --- | --- | --- |
| Token is read-only | Sign-in works, Publish fails | Set **Contents: Read and write** |
| Token expired | Worked before, fails now | Make a new token |
| Token not scoped to this repo | Sign-in fails, or Publish fails | Add `Wisdom9116/UkAaB` |

## The fix (about 60 seconds)

1. Open <https://github.com/settings/personal-access-tokens>
   — if your existing token is listed, click it and skip to step 4.
2. To make a new one: <https://github.com/settings/personal-access-tokens/new>
3. **Repository access** → *Only select repositories* → `Wisdom9116/UkAaB`.
4. **Permissions** → *Repository permissions* → **Contents → Read and write**
   (this is the only permission the panel needs).
5. If you are editing an existing token, press **Save**; otherwise set an expiry
   (90 days is fine) and press **Generate token**.
6. Copy it (`github_pat_…`) and paste it into the red bar in the admin panel,
   then press **Sign in again**. Your edits stay where they are — press
   **Publish changes** once the bar disappears.

## What the panel now does for you

- **At sign-in** it checks whether the token can write, so a read-only token is
  flagged immediately instead of at the next publish.
- **On a refused publish** it shows a red bar with the exact fix and a link to
  the token page, and says plainly that no data was lost.
- **Re-authenticating** swaps the token in place: the page is not reloaded, so
  tips you have typed but not published are still in the form.
- If the new token is also bad, the old one stays active — you can retry.

## If it still fails

- Check the repo name in the token: it must be exactly `Wisdom9116/UkAaB`.
- An organisation can leave a token **pending approval**; the token shows as
  “Pending” on the token page until an owner approves it.
- Classic tokens work too, if they carry the **`repo`** scope.
- Last resort: send a message in the Arena chat and the change can be committed
  for you.
