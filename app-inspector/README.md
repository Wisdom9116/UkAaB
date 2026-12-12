# App Inspector

A small Android utility that shows what the apps on your phone actually are:
package name, version, target Android version, install and update dates, APK
size, the certificate each app is signed with, and every permission it asks for.
You can search the list, sort it by name, recency, size or SDK, filter out system
apps, copy a full report, or share it.

It also checks an `.apk` file: share a downloaded APK to App Inspector and it
shows that file's signature next to the installed app's, which is how you spot a
repackaged build signed with someone else's key.

Nothing leaves the device. The app has **no internet permission**, no analytics,
no libraries, and collects no data — it only reads package metadata that Android
already exposes.

| | |
| --- | --- |
| Package | `com.ukaab.appinspector` |
| Version | 1.10.0 (versionCode 15) |
| Android | 8.0+ (minSdk 26), targetSdk 36 |
| APK | [`AppInspector.apk`](AppInspector.apk) (~490 KB, includes the Studio's copy of the game) |
| Permissions | `QUERY_ALL_PACKAGES` only (needed on Android 11+ to list apps) |

## Editing is paid · GH₵20 a month

Reading is free: every app, its files, its dex class list, signatures, permissions
and reports. **Changing** files inside another app's APK is the paid feature —
editing an asset and repacking, or editing a dex string table — and it costs
**GH₵20 a month**, paid by **Telecel Cash to 0202093415** (also the WhatsApp line,
`+233 20 209 3415`).

1. Open **Unlock GH₵20** in the header.
2. Send GH₵20 by Telecel Cash to **0202093415**.
3. Tap **Ask for the code on WhatsApp** — it opens a chat with that number and a
   ready message. Send your payment confirmation.
4. The owner checks the payment and sends the unlock code back. Type it into
   **Unlock this phone**. Editing then works for 31 days.

The code is checked offline (the app has no internet permission and no accounts),
so nothing is uploaded and no subscription server exists.

### The code

The current code is the short word `Y@w`. Change it in one place,
`code()` in `Licence.java`; it is stored as separate characters and never as a
literal in the APK.

### What protects the paid part

- The release APK is built with **R8 in release mode**, so the classes and methods
  that check the code are renamed and shrunk — there are no readable names left to
  aim a patcher at.
- Before a code is accepted the app verifies it is **the build signed with the
  owner's certificate**, that it is **not debuggable**, and that **no debugger is
  attached**. A repackaged or re-signed copy fails closed and stays locked.
- The code is not a string constant in the APK, so `strings`, jadx or apktool do
  not reveal it; it is assembled at runtime.
- It does **not** stop someone who rewrites the bytecode by hand — nothing without
  a server can. The signature check means their patched, re-signed copy stays
  locked, which is the practical limit. If you later want a hard guarantee, the
  next step is an account plus a licence check over HTTPS (the app would need the
  internet permission, and a small backend on Vercel or Supabase would issue and
  verify months).

## Install

Copy `AppInspector.apk` to the phone and tap it (allow "install unknown apps"
for your file manager), or run:

```sh
adb install -r AppInspector.apk
```

The build in this repo is signed with a **throwaway preview key**, so Android
treats it as an unknown developer. Rebuild with your own key before publishing.

## Files inside any app

Every app's detail screen now has **Files inside this app**, which opens that
APK and lists what it ships: `assets/`, `res/`, `lib/` native libraries, the
manifest, `resources.arsc` and every `classes*.dex`.

- **Text-like files** (assets, raw JSON/JS/CSS, `.txt`, `.xml`, `.svg`, …) are
  shown as text, and with a paid month they are **editable**: tap **Edit file**, change the text,
  then **Save & repack APK**. The app writes a copy of that APK with your change
  into `Android/data/com.ukaab.appinspector/files/exports/` and opens the share
  sheet, so you can keep it as a study copy. The copy is unsigned — Android will
  not install it over the installed app, which is deliberate: this is a way to
  read and modify a package for yourself, not to replace somebody's paid app.
- **Dex bytecode** (`classes*.dex`) is decoded to a class list with method names —
  that is as close to "the app's code" as a phone can get, because Java sources
  are not in the APK. The decoder is bounds-checked and never throws: on a file it
  cannot parse it falls back to the readable strings with a note, so tapping a dex
  can't take the app down.
- **Dex is editable too (paid).** *Edit dex* opens the file's **string table** — every
  class name, method name, field name, type descriptor and string constant in the
  file, one `index<TAB>text` line each, with *Find*. Change a line, tap
  *Save & repack APK*, and the app writes a new dex (fresh string_data block,
  repointed `string_ids`, updated map/header sizes, recomputed SHA-1 and Adler-32),
  re-reads it to prove it still parses, stores it uncompressed in a copy of the APK
  and shares it. Renaming `Lcom/example/Old;` to `Lcom/example/New;` really does
  rename it in the compiled code. The instruction stream inside a method is still
  out of reach — that needs a compiler, not a text field — and the screen says so.
- **Compiled resources** (`AndroidManifest.xml`, `res/*`) are binary XML/ARSC; the
  readable strings inside are extracted, and the app's own manifest is already
  shown decoded on the detail screen.

**Open this app in the Studio** now always opens, for every app:

- **Web apps** (an `index.html` in `assets/`) are imported into a per-app working
  folder. Their files appear as chips, the live preview runs them, and you can
  edit, rename and export — a real path from "another app" to "my clone".
- **Native apps** open on a built-in file browser for that APK: assets, `res/`,
  `lib/` libraries, manifest, resources and dex. Any file can be opened; text
  entries also show **Edit**, which leads to the same *Save & repack APK* flow. There is no preview because there is nothing to run. Native apps cannot be rebuilt on the phone: there is no
compiler or re-packer in the app, and Android will not install an APK re-signed
with your key anyway unless you uninstall the original — so the tool reads and
exports, it does not patch.

Reading APKs relies on Android exposing the APK path; most devices allow it for
installed packages, and newer Android versions increasingly restrict it. If a
device refuses, the screen says so instead of failing silently.

## Game Studio

The **Studio** button in the header opens a small workshop built around the
Bubble Skies game that ships inside this app. It exists to help you read a real
game and then make your own version of it:

- **Read every file.** `index.html`, `style.css`, `engine.js` (the whole rule set),
  `game.js`, `scene.js`, `marbles.js`, `sound.js` and a `README.txt` that walks
  through how the game is put together, in reading order.
- **Edit and run.** Change a number in `engine.js`, tap **Save**, and the live
  preview restarts with your change — no build step. JavaScript errors appear
  in the red console strip with a line number.
- **Rename it.** Type a name and tap **Set**: the title and the logo become your
  text in the preview.
- **Save copy / Export.** *Save copy* writes a runnable folder to
  `Android/data/com.ukaab.appinspector/files/clones/`. *Export* zips the folder
  (with your name baked in) and opens the share sheet, so you can send it to
  Drive, a file manager or a PC.
- **Reset** brings back the original files at any time.

Edits live in the app's cache, so they survive restarts but not *Clear storage*.
Nothing is uploaded; there is still no internet permission.

## What the screens show

- **List** — every visible app with icon, name, package, version, size and target
  SDK. The filter starts on *My apps*; switch to *All apps* to include system
  packages. Search matches names and package names.
- **Detail** — versions, sizes, dates, installer package, target and minimum SDK,
  the SHA-256 of each signing certificate (selectable, so you can compare it with
  a value a developer publishes), the full permission list, plus:
  - **Copy full report** — a plain-text block for a bug report or a message.
  - **Open system app info** — jumps to Android's own app screen.
- **APK check** — opened from "Open with" on an `.apk`; shows the file's
  signature, version, SDK and permissions, and says whether it matches the
  installed copy.

## Build

Framework only (no AndroidX, no dependencies), so plain Gradle is enough:

```sh
./gradlew :app:assembleDebug     # app/build/outputs/apk/debug/app-debug.apk
```

Needs JDK 17 and Android SDK platform 36. The project uses AGP 8.11.1 through the
checked-in Gradle 8.13 wrapper.

## Layout

```
app-inspector/
├── app/src/main/java/com/ukaab/appinspector/
│   ├── MainActivity.java   list, search/sort, detail and APK-check screens
│   ├── AppInfoLoader.java  reads packages, signatures, permissions, sizes
│   ├── ApkFile.java        reads a shared .apk and compares signatures
│   ├── Report.java         plain-text report and SDK naming
│   ├── Studio.java         file browser, text editor, live preview, export
│   ├── PackageFiles.java   lists/reads/repacks files inside an APK, decodes dex
│   ├── Zips.java           packs a clone into a zip
│   └── ExportsProvider.java  hands the zip to the share sheet safely
├── app/src/main/assets/studio/  the game the Studio lets you edit
├── app/src/main/res/       theme, strings, adaptive launcher icon
└── AppInspector.apk        signed preview build
```

## Preview & fix

Every app in the detail screen has **Preview & fix problems** (free). It answers
two questions in one screen:

- **Checks** — why this app might be failing *on this phone*: needs a newer
  Android than it has, prepared for an older Android (compatibility behaviour
  applies), disabled, no readable APK, sideloaded vs Play Store, signed with a
  debug key, native libraries built for a different CPU, installed as split APKs,
  or no `classes.dex` at all. Each row carries the fix that actually applies, and
  problems light up an **Open Android's app info** button where the fix lives.
- **Processing the APK** — a single pass over the file: how many files, dex,
  assets and native libraries it ships, the class/string counts of every dex, and
  a count of the error, log and crash text its developer left in the code, so a
  failing app has something concrete to work from. The whole report shares as
  text, on top of the existing app report.

**Why it closed** is the live part: Android keeps a short history of every process
exit per app, and from Android 11 this tool reads it for the app you are looking
at — each exit with its time, the reason (Java crash, native crash, not
responding, out of memory, stopped by you, package updated…), what that reason
means in practice, and the system's description when it has one, including the
stack trace lines. The newest record is also folded into the headline and the
shared report. Where the phone does not keep the history (Android 10 and older,
or a device that restricts it) the screen says so instead of showing an empty
list. The API is reached by reflection, so the build still runs on every version
this project supports.

**The app's own crashes are recorded too.** An uncaught exception cannot be
caught after the fact, but it can be recorded on the way out: the app writes the
trace, lets Android close it as usual, and shows the trace once on the next
launch with a copy button.

**The compatibility toggle** at the top of the screen is per app and remembered.
On, the app is treated as prepared for this Android version and version drift is
an informational note; off (strict), every mismatch counts as a problem and shows
up in the headline. The app list shows `preview on` / `preview strict` on each
row so the setting is visible before opening anything.

What the preview deliberately does **not** do is run the other app's code.
Executing an untrusted APK inside this app needs a virtual machine, would be a way
to be attacked, and could not be done honestly in a tool that promises no
internet. It reads the app's own files instead, which is where the crashes are
actually explained, and the screen says so rather than pretending.

## Speed

The first screen used to wait for every installed app's permissions, signing
certificates and icon before drawing anything. Now:

- the package manager is asked once, for labels, versions, sizes and dates only;
- rows draw immediately and icons are decoded on a two-thread queue, cached on
  the item, and dropped into place when they arrive;
- certificates, permission labels and the installer package are loaded for the
  one app you open, not for all 359.

On a phone with 359 apps that turns a multi-second blank first screen into a list
you can scroll while icons fill in.

## The compiler

`DexForge` compiles **dalvik assembly** — the instructions a Java compiler ends up
producing — into a real, loadable `classes.dex`, on the phone, with no toolchain.
It is an assembler, not a Java front end: you write instructions, not generics,
overloads or imports. In the Studio tap **Compile**:

```
class Lcom/ukaab/mine/Hello;
super Ljava/lang/Object;
method public static int twice(int)
  add-int v0, p0, p0
  return v0
end
```

Any class the device already has can be called, and the compiler adds the
reference for you:

```
sget-object v0, Ljava/lang/System;->out:Ljava/io/PrintStream;
const-string v1, "hello"
invoke-virtual {v0, v1}, Ljava/io/PrintStream;->println(Ljava/lang/String;)V
move-result-object v0
```

A constructor is written without a return type — `method public <init>()` — and is
always void. Anything else needs the return type first: `method public void run()`,
`method public static int twice(int)`.

The writer emits the header, sorted string/type/proto/field/method id tables,
class data with index deltas, code items, type lists, a map list, the SHA-1
signature and the Adler-32 checksum. **Every result is read back** through the
app's own crash-proof dex reader before it is offered; a mistake is a message,
never a corrupt file. **Put in APK** writes it beside the app's own code as
`classes2.dex` (or the next free number) in a copy you export.

What it does *not* do: build a whole app from Java source, run another app's code
inside this one, or produce a signed APK — the copy it writes still needs signing
before Android will install it, and it runs with the app's own permissions.

Verified off-device: the assembled dex decodes cleanly (classes, methods, every
instruction, branches, string literals) and `d8` accepts and re-emits it
byte-for-byte.

## The fix bench

Every finding in the preview carries the strongest action this app is allowed to
take, and each one does real work:

| Finding | Action |
| --- | --- |
| Needs a newer Android | Opens the Play Store listing, then a store search, then copies the package name |
| The app is disabled | Opens the app's own App info screen |
| Native code is for another CPU | **Repairs a copy**: rebuilds the zip and drops libraries built for CPUs this phone does not have |
| A dex that could not be read / no dex | Same repair, with an explanation when the APK cannot be salvaged |
| Signed with a debug key | Reads and shows the signature |
| A crash, ANR or kill in the exit history | Opens the repair bench |

The bench itself (**Fix a problem** on any app) adds: storage & cache, battery &
background, the store listing, **back up the APK**, **check the signature**, a
button into the compiler, and **copy the report** — app, Android version, phone
model, failed checks and the last exit — ready to paste to a developer.

What Android will not let one app do: press *Force stop*, clear another app's
data, change another app's compatibility switches, or read its logs. For those the
bench opens the exact system screen that does it and says so, instead of showing a
button that pretends.

## Installing a build

**Install** in the header takes any APK on the phone: a download, a backup, or one this app
built. It copies the file into the app's own cache, reads it, tells you what it is, and only
then offers it to Android's installer.

The check answers the questions that decide whether install is a good idea:

| Check | What it catches |
| --- | --- |
| Manifest and dex present | A zip that is not an app, or one that installs then fails to start |
| Signature | Unsigned files, which Android refuses outright |
| Same signing key as the installed copy | A repackaged app with the same name — Android refuses it as an update, and warns you before you try |
| Version code | A downgrade Android may refuse |
| Minimum Android | A build too new for this phone |
| Native code (ABIs) | Libraries for another CPU — the classic "installs then closes" |

If the signing key differs, it says so plainly and offers the App info screen instead of a
button that would fail; installing over it would mean uninstalling first, which erases that
app's data.

APKs this app has already written — repaired, backed up, compiled, or exported — are listed
by name and size for one-tap re-install.

What it does not do, and cannot: install without confirmation. Android shows its own screen
for every install and no third-party app can bypass it. Split-APK bundles (`.apks`,
`.xapk`) are recognised and refused with an explanation rather than half-installed.

The staging copy is served through the app's own content provider
(`content://com.ukaab.appinspector.exports/installs/…`), so the installer can read it without
any storage permission and without exposing the file to anything else.

## Finding a file in a big APK

An APK with thousands of entries used to mean scrolling. Both file browsers — **Files
inside this app** and the Studio's file list — now open with a search box, a count of what
is showing, and quick filters.

| You type | You get |
| --- | --- |
| `game` | anything with "game" in the path, case-insensitively |
| `assets js` | the two words anywhere, in any order (`assets/js/game.js`, `assets/js/engine.js`) |
| `*.png` or `.png` | everything ending in `.png` |
| `ext:so` | the same, spelled out — native libraries |
| `classes` | `classes.dex`, `classes2.dex` — an exact name ranks above a partial one |
| `lib/arm64` | a folder, matched as part of the path |

Under the box are the folders the match is in, with counts (`assets 6`, `lib 3`), so one tap
narrows to a folder; the active filter shows as a chip you can tap to clear. While a search
is on, each row leads with the file name and shows its folder above it, so two
`libgame.so` files are still tellable apart. Matches are ranked: exact name, then name
prefix, then name, then folder, then path.

## When something goes wrong

The app now explains itself instead of closing:

- **A card under the header** on the next launch: the exception, the first frames, and
  **Copy the whole trace**. It stays until you clear it — no dialog to dismiss by accident.
- **A bare crash screen** if the main screen itself cannot be built: one hard-coded
  TextView that names the error and points at the trace. It uses no resources, so a
  resource or layout problem cannot take it down as well.
- **Startup is no longer all-or-nothing**: if building the list fails, the app shows what
  broke and stays open rather than dying.
- The trace is written to both shared preferences and a file, with `commit()` rather than
  `apply()`, so it survives a process that dies immediately.

### 1.10.0 — install any build

The installer above. The decision table was exercised on real APKs: a good build, one with no
dex, one with no manifest, a truncated file and a non-zip — each produced the sentence that
explains it — plus every verdict branch (key mismatch, downgrade, update, unsigned, too-new
Android, wrong CPU).

### 1.9.0 — find any file without scrolling

Search, counts, folder chips and ranking in both file lists, in one shared helper
(`FileSearch`) so the two screens behave identically. Verified against a realistic APK
listing: free text, multi-word, `*.ext`, `.ext`, `ext:`, exact names, folder paths,
no-match and grouping all return the right files in the right order.

### 1.8.2 — the app cannot close without saying why

The report above, plus a compiler that can no longer throw: `compile()` guards parsing,
indexing, assembly and writing, so a malformed line is a message on the compiler screen
instead of an exception on a background thread. Fuzzed with 4,000 random sources and 33
deliberately broken ones — no exception escapes, every case is a sentence. Also fixed a
real one found this way: `implements` with nothing after it threw
`StringIndexOutOfBoundsException`.

### 1.8.1 — fix: the fix and compiler buttons closed with a looper error

Tapping **Compile** or any bench action showed *"Open the compiler failed · Can't create
handler inside thread Thread[apk-work,5,main] that has not called Looper.prepare()"*.
The bench ran its click work through the helper meant for file reading, which hands the
work to a background thread — and those actions build a screen. Building a view, a dialog
or a toast needs a thread with a looper, which only the main thread has.

`runSafely` now runs every screen-touching action on the main thread (and moves itself
there when called from anywhere else), `safely` stays for pure file work, `overlay`
moves itself to the main thread instead of throwing, `toast` re-posts itself to the main
thread when called from a worker, and compiling a large file happens on a worker with
the verdict posted back to the UI. The header title also gets its own line — the plan and
Studio chips used to squeeze "App Inspector" into a one-character column.

### 1.8.0 — compiler and fix bench

See *The compiler* and *The fix bench* above. The assembler was tested off-device
against `d8` and a full instruction decode: fields, interfaces, constructors,
loops, branches, string literals, `/range` invokes, arrays, 8/16-bit literals and
calls into the Android framework. Error paths were tested too — empty source,
missing `end`, unknown mnemonic, unknown label, a register past the end of the
file — each returns a sentence, not an exception. The fix bench's file repair was
built on the same zip rules as the existing re-packer.

### 1.7.0 — crash history

The preview now reads Android's record of why an app actually closed (crash,
native crash, ANR, low memory, force stop, update), with times, plain-English
explanations and the system's own description, and includes it in the headline
and the shared report. This app records its own last crash trace and shows it on
the next launch. Readings are by reflection and fail closed with an explanation.

### 1.6.0 — preview & fix, per-app compatibility toggle

New diagnostics screen for every app, with the checks above, a processing pass
over its APK and a per-app compatibility toggle that relaxes or tightens the
version checks. Free; editing stays behind the GH₵20 month.

### 1.5.1 — fix: app closed when a row was tapped

1.4.0 stopped looking up the installer package for list rows to make startup
faster, which left `Item.installer` null; the detail screen called
`installer.isEmpty()` on the first tap and took the app down. Fields that the UI
dereferences now default to empty strings, and every screen builder runs through
a guard: if one fails, the half-built screen is removed, an explanation is shown,
and the app stays on the list instead of closing.

### 1.5.0 — one unlock code, WhatsApp, tamper checks

The monthly code is a single word (`Y@w` for now), sent over WhatsApp after the
payment is confirmed; the paywall has a WhatsApp button that opens the chat with
the message ready. Unlocking now also requires the build to carry the owner's
signing certificate, to be non-debuggable and to have no debugger attached, and
the release APK is obfuscated with R8 so the check has no readable names.

### 1.4.0 — faster start, paid editing

Startup no longer hashes every certificate and decodes every icon before the list
appears (see *Speed*). Editing is now behind the GH₵20/month unlock described
above; reading is unchanged and free.

### 1.3.0 — dex crash, read-only files, editable dex

Two things were broken in 1.2.0. Tapping a `classes*.dex` could kill the app:
the dex parser read its tables from hard-coded header positions rather than the
offsets the header declares, so on real APKs it walked the wrong memory, and an
exception on that background thread is fatal on Android. It now uses the declared
`string_ids`/`type_ids`/`method_ids`/`class_defs` offsets, bounds-checks every
read and catches `Throwable`, so a bad file produces a message, not a crash.
Verified against the app's own dex (109 classes, 806 methods, 1280 strings, all
names resolved) and a truncated, random and zeroed copy.

Files in the Studio were readable but not editable. Text entries now carry an
**Edit** action with a full-screen editor and **Save & repack APK**, which writes
a modified unsigned copy of the APK to the exports folder and shares it. Dex files
go further: their string table (class names, method names, string constants) is
editable, and saving rewrites the dex and repacks the APK around it. That path was
tested on a real dex — round-tripping 1277 strings through *open → apply* produces
a file that androguard still parses (109 classes, 806 methods) and that D8
re-compiles.

### 1.0.1 — fixes "Studio does nothing"

The detail and Studio screens were being added to a vertical `LinearLayout` that
the full-height app list already filled, so they were laid out below the visible
area. They now stack in a `FrameLayout`. The Studio also shows a short toast on
open and an error dialog if it cannot start, instead of failing silently.


Compiled and dexed against Android API 36, signed with APK signature schemes v2
and v3, and verified with `apksigner`, `zipalign` and `aapt2` (manifest, minSdk,
targetSdk and launcher activity all check out). The Java was reviewed for
save/restore, back navigation and the share intent, but the build has **not been
run on a physical device or emulator** in this environment — install it and tap
around as the first real test.
