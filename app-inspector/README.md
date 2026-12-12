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
| Version | 1.0.1 (versionCode 2) |
| Android | 8.0+ (minSdk 26), targetSdk 36 |
| APK | [`AppInspector.apk`](AppInspector.apk) (~490 KB, includes the Studio's copy of the game) |
| Permissions | `QUERY_ALL_PACKAGES` only (needed on Android 11+ to list apps) |

## Install

Copy `AppInspector.apk` to the phone and tap it (allow "install unknown apps"
for your file manager), or run:

```sh
adb install -r AppInspector.apk
```

The build in this repo is signed with a **throwaway preview key**, so Android
treats it as an unknown developer. Rebuild with your own key before publishing.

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
│   ├── Zips.java           packs a clone into a zip
│   └── ExportsProvider.java  hands the zip to the share sheet safely
├── app/src/main/assets/studio/  the game the Studio lets you edit
├── app/src/main/res/       theme, strings, adaptive launcher icon
└── AppInspector.apk        signed preview build
```

## Testing status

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
