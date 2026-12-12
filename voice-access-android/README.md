# Voice Local for Android

A native Android prototype inspired by voice-accessibility tools. It targets Android 13 for compatibility with Go Edition phones such as the Infinix SMART 8. Unlike the browser demo in the repository, this app uses Android's on-device `SpeechRecognizer` and an `AccessibilityService` so spoken commands can act on accessible controls across apps.

## Build

Open this folder as a Gradle Android project in Android Studio, or build with Gradle installed:

```sh
gradle assembleDebug
```

The APK is written to `app/build/outputs/apk/debug/app-debug.apk`.

## First run

1. Install and open Voice Local on an Android 13+ device with an on-device recognition service.
2. If the app reports no on-device speech service, tap **Install speech service** to open Google Play for **Speech Recognition & Synthesis**. Install/update it, return to Voice Local, then tap **Prepare offline English**. The first model download needs internet; availability is provider/device dependent.
3. Enable **Voice Local phone controls** under Android Accessibility settings. This is required for system navigation and accessible on-screen controls.
4. Grant microphone permission and tap **Start listening**. Android shows an ongoing notification; use its **Stop** action to end the microphone session.
5. Grant camera permission if you want flashlight commands.

The app creates only an on-device recognizer and never falls back to a cloud recognizer. If the device has no local speech provider/model, voice input will not work until one is installed in Android's speech settings.

## Prototype command coverage

- Navigation: go back, go home, recent apps, scroll up/down.
- Accessible controls: show numbered overlays, tap a number, or tap/click/select by visible text.
- Phone controls: volume up/down, mute, flashlight, vibration.
- Intents: timer, dialer, Wi-Fi, Bluetooth, display, sound and accessibility settings.

Android restricts apps from silently toggling some protected radios and settings. Wi-Fi/Bluetooth commands open their system settings rather than bypassing those restrictions. This is not affiliated with Google Voice Access and does not reproduce its branding.

Accessibility access can inspect visible interface text to find a requested control. It is opt-in, disclosed in the service prompt, and needed for cross-app control. Review the permissions before enabling it.
