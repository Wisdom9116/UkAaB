#!/bin/sh
# Builds the APK with the Android SDK build tools only (no Gradle downloads).
# Requires a JDK 17 and an Android SDK with platform 36 + any build-tools.
#
#   ANDROID_HOME=~/Android/Sdk tools/build-apk.sh
#   ANDROID_HOME=... KEYSTORE=my.jks KEY_ALIAS=game tools/build-apk.sh
#
# With KEYSTORE set the APK is signed (apksigner asks for the passwords and
# writes `bubble-skies-1.0.0.apk` into downloads/). Without it the unsigned APK
# is left in build/bubble-skies-1.0.0-unsigned.apk.
set -eu
root=$(cd "$(dirname "$0")/.." && pwd)
sdk=${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}
[ -n "$sdk" ] || { echo "Set ANDROID_HOME to your Android SDK" >&2; exit 1; }
java_home=${JAVA_HOME:-$(dirname "$(dirname "$(readlink -f "$(command -v java)")")")}
platform=${PLATFORM:-android-36}
tools=$(find "$sdk/build-tools" -mindepth 1 -maxdepth 1 -type d | sort -V | tail -1)
[ -n "$tools" ] || { echo "No build-tools in $sdk" >&2; exit 1; }

work=$root/build/apk
rm -rf "$work"
mkdir -p "$work/gen" "$work/classes" "$work/flat"
cd "$work"

# aapt2 needs a package attribute even though Gradle supplies the namespace.
sed 's/<manifest /<manifest package="com.ukaab.bubbleskies" /' \
  "$root/app/src/main/AndroidManifest.xml" > AndroidManifest.xml

"$tools/aapt2" compile --dir "$root/app/src/main/res" -o flat/
"$tools/aapt2" link -I "$sdk/platforms/$platform/android.jar" \
  --manifest AndroidManifest.xml --java gen \
  --min-sdk-version 26 --target-sdk-version 36 \
  --version-code 1 --version-name 1.0.0 \
  -A "$root/web" flat/*.flat -o base.apk

"$java_home/bin/javac" -source 8 -target 8 -nowarn \
  -bootclasspath "$sdk/platforms/$platform/android.jar:$sdk/platforms/$platform/core-lambda-stubs.jar" \
  -d classes $(find gen "$root/app/src/main/java" -name '*.java')

"$java_home/bin/java" -cp "$tools/lib/d8.jar" com.android.tools.r8.D8 \
  --lib "$sdk/platforms/$platform/android.jar" --release --min-api 26 \
  --output . $(find classes -name '*.class')

zip -q base.apk classes.dex
"$tools/zipalign" -f 4 base.apk unsigned.apk

if [ -n "${KEYSTORE:-}" ]; then
  out=$root/../downloads/bubble-skies-1.0.0.apk
  mkdir -p "$(dirname "$out")"
  printf 'Keystore password: '; stty -echo; read -r storepass; stty echo; echo
  "$java_home/bin/java" -jar "$tools/lib/apksigner.jar" sign \
    --ks "$KEYSTORE" --ks-key-alias "${KEY_ALIAS:-game}" \
    --ks-pass "pass:$storepass" --out "$out" unsigned.apk
  "$java_home/bin/java" -jar "$tools/lib/apksigner.jar" verify "$out"
  "$tools/zipalign" -c 4 "$out"
  echo "Signed: $out"
else
  cp unsigned.apk "$root/build/bubble-skies-1.0.0-unsigned.apk"
  echo "Unsigned: $root/build/bubble-skies-1.0.0-unsigned.apk"
fi
