# Bubble Skies

An original, offline bubble shooter for Android with a matching browser build.
Clear the floating islands of bubbles before you run out of shots or they reach
the danger line. Pop three or more of a colour, cut loose whole clusters for
double points, and spend the rainbow and fireball boosters when a level looks
hopeless.

Everything in this folder is self-contained: no network calls, no analytics, no
third-party runtime code. The 24 levels, artwork, fonts and sound are made for
this game.

| | |
| --- | --- |
| Package | `com.ukaab.bubbleskies` |
| Version | 1.0.0 (versionCode 1) |
| Android | 8.0+ (minSdk 26), targetSdk 36 |
| Installable APK | [`downloads/bubble-skies-1.0.0.apk`](../downloads/bubble-skies-1.0.0.apk) (526 KB) |
| Play online | `npm start` → <http://localhost:8080> |

![Bubble Skies on a phone](docs/phone.webp)

## Play

- **Aim** by dragging anywhere on the sky (or tapping a target) and release to
  shoot. The dotted guide shows bounces off the side walls.
- **Match 3+** of one colour. Bubbles cut off from the ceiling fall for double
  points.
- **Swap** the loaded bubble with the next one using the arrows button, `X`.
- **Rainbow** clears every bubble of the colour it touches; **fireball** pops
  everything along its path. Tap the booster to arm it, tap again to disarm.
- Beat the **score target** for stars, finish the board to win the level, then
  replay for a higher score. Progress, best scores, sound and symbol settings
  are kept on the device.
- Keyboard: `←`/`→` aim, `Space` shoot, `X` swap, `1`/`2` boosters, `P`/`Esc`
  pause. Screen readers get labels on every control; colour symbols add a shape
  to each bubble for colour-blind players.

## Web build

```sh
cd bubble-skies
npm start          # static server on 0.0.0.0:8080
npm test           # engine and level tests (Node 18+, no dependencies)
npm run levels     # table of shots/jumps/stars from a reference player
```

The web build is plain ES modules and canvases, so any static file server works.
Opening `web/index.html` from `file://` will not work in Chrome because ES module
imports need an HTTP origin; use `npm start` (or any static server) instead.

## Android build

The Android project is a thin, fully offline native shell: one activity hosts a
WebView whose requests are served straight out of the APK's assets from
`https://appassets.androidplatform.net/`. That gives the game a normal HTTPS
origin (so modules and `localStorage` work) while the WebView has file and
network access switched off. The same web sources are the app's assets, so the
browser preview and the app cannot drift apart.

Requirements: JDK 17 and Android SDK platform 36 (`ANDROID_HOME` or
`local.properties`). Without Gradle, `tools/build-apk.sh` does the same job with
just the SDK's `aapt2`, `d8` and `zipalign` (set `KEYSTORE`/`KEY_ALIAS` to sign).
With Gradle:

```sh
cd bubble-skies
./gradlew :app:assembleDebug      # app/build/outputs/apk/debug/app-debug.apk
./gradlew :app:assembleRelease    # unsigned release APK
```

`app/build.gradle.kts` uses the Android Gradle Plugin 8.11.1 and the checked-in
Gradle 8.13 wrapper. To build a release yourself, create a keystore and pass it
to Gradle:

```sh
keytool -genkeypair -keystore my-release.jks -alias game -keyalg RSA \
  -keysize 3072 -validity 10000 -dname "CN=Your Name"
./gradlew :app:assembleRelease \
  -Pandroid.injected.signing.store.file=$PWD/my-release.jks \
  -Pandroid.injected.signing.store.password=… \
  -Pandroid.injected.signing.key.alias=game \
  -Pandroid.injected.signing.key.password=…
```

The APK in `downloads/` was signed with a throwaway **test key** generated for
this preview build, because no real developer key exists for this project.
Android will therefore show it as unknown/unofficial software, and a future
build signed with a different key will not install over it. Generate and keep
your own key before publishing anywhere; never commit it (`.gitignore` covers
`*.jks`/`*.keystore`).

Install on a phone with `adb install -r downloads/bubble-skies-1.0.0.apk`, or
copy the file over and allow "install unknown apps" for your file manager.

## Layout

```
bubble-skies/
├── web/                     the game itself (also the APK's assets)
│   ├── engine.js            deterministic hex-grid rules, no DOM
│   ├── game.js              input, animation, menus, saves
│   ├── scene.js             cached sprites, board/flight rendering
│   ├── marbles.js           procedural glossy bubble sprites
│   ├── sound.js             synthesised Web Audio effects
│   ├── style.css, index.html
│   ├── art/                 original skies, wordmark, Pip, launcher
│   └── fonts/               Lilita One + Nunito (SIL OFL, licences included)
├── app/src/main/            Android host activity, manifest, icon
├── test/                    engine tests and the reference player
├── tools/build-apk.sh       SDK-only build/sign script
├── docs/                    screenshot for this README
└── gradle/                  wrapper for Gradle 8.13
```

## Testing notes

`npm test` covers the rules (matching, drops, boosters, danger line, win/loss,
star marks), the geometry (wall bounces, every angle, clipped input) and a full
greedy play-through of all 24 levels, so no level can ship unwinnable. The
layout was checked in Chromium at phone, tablet, desktop and landscape sizes,
with touch and mouse input. The APK was verified with `apksigner`, `zipalign`
and `aapt2`; it has **not** been run on a physical Android device or emulator in
this environment. Treat the first install as a real-device smoke test.
