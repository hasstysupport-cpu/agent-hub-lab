#!/usr/bin/env bash
# Build a tiny separate Android WebView test APK with the real terminal's HTML.
# This uses only Android SDK tools and synthetic text. Nothing modifies the release APK.
set -euo pipefail
ROOT=$(pwd)
QA=$(mktemp -d)
trap 'rm -rf "$QA"' EXIT
SDK=${ANDROID_SDK_ROOT:-$ANDROID_HOME}
TOOLS="$SDK/build-tools/37.0.0"
ANDROID_JAR="$SDK/platforms/android-34/android.jar"
test -f "$ANDROID_JAR"; test -x "$TOOLS/d8"
mkdir -p "$QA/assets" "$QA/classes" "$QA/dex" shots
node scripts/terminal-android-html.cjs "$ROOT" "$QA/assets/terminal.html"
cat > "$QA/AndroidManifest.xml" <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="ai.agenthub.terminalqa">
  <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="34"/>
  <application android:label="Terminal QA" android:theme="@android:style/Theme.Material.NoActionBar" android:allowBackup="false">
    <activity android:name=".TerminalWebViewSmoke" android:exported="true" android:windowSoftInputMode="adjustResize">
      <intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter>
    </activity>
  </application>
</manifest>
XML
javac --release 8 -classpath "$ANDROID_JAR" -d "$QA/classes" scripts/TerminalWebViewSmoke.java
"$TOOLS/d8" --lib "$ANDROID_JAR" --min-api 24 --output "$QA/dex" "$QA/classes/ai/agenthub/terminalqa/TerminalWebViewSmoke.class"
"$TOOLS/aapt" package -f -M "$QA/AndroidManifest.xml" -A "$QA/assets" -I "$ANDROID_JAR" -F "$QA/unsigned.apk"
(cd "$QA/dex"; "$TOOLS/aapt" add "$QA/unsigned.apk" classes.dex)
"$TOOLS/zipalign" -p -f 4 "$QA/unsigned.apk" "$QA/aligned.apk"
# Disposable fixture-only signing key, not the AgentHub release signing key.
keytool -genkeypair -keystore "$QA/qa.jks" -storepass fixture-only -keypass fixture-only -alias fixture -dname 'CN=Terminal QA' -keyalg RSA -keysize 2048 -validity 3 >/dev/null 2>&1
"$TOOLS/apksigner" sign --ks "$QA/qa.jks" --ks-pass pass:fixture-only --out "$QA/fixture.apk" "$QA/aligned.apk"
adb install -r "$QA/fixture.apk"
adb shell am start -n ai.agenthub.terminalqa/.TerminalWebViewSmoke
for i in $(seq 1 30); do
  adb logcat -d -s AH_TERMINAL_QA:I > shots/terminal-webview-log.txt
  if grep -q TERMINAL_QA_PASS_LOGICAL_COPY shots/terminal-webview-log.txt && grep -q TERMINAL_QA_PASS_RTL_FONT shots/terminal-webview-log.txt; then break; fi
  if grep -q TERMINAL_QA_FAIL shots/terminal-webview-log.txt; then cat shots/terminal-webview-log.txt; exit 1; fi
  sleep 1
done
grep -q TERMINAL_QA_PASS_LOGICAL_COPY shots/terminal-webview-log.txt
grep -q TERMINAL_QA_PASS_RTL_FONT shots/terminal-webview-log.txt
sleep 2
adb exec-out screencap -p > shots/08-terminal-android-arabic.png
# Actual keyboard path: tap the WebView, send synthetic ASCII without credentials.
adb shell input tap 150 250
adb shell input text terminalQA
for i in $(seq 1 20); do
  adb logcat -d -s AH_TERMINAL_QA:I > shots/terminal-webview-log.txt
  if grep -q TERMINAL_QA_PASS_NATIVE_IME shots/terminal-webview-log.txt; then break; fi
  if grep -q TERMINAL_QA_FAIL shots/terminal-webview-log.txt; then cat shots/terminal-webview-log.txt; exit 1; fi
  sleep 1
done
# Native WebView actual input bytes; no fabricated PTY echo or provider usage.
grep -q TERMINAL_QA_PASS_HARDWARE_TEXT shots/terminal-webview-log.txt
grep -q TERMINAL_QA_PASS_NATIVE_IME shots/terminal-webview-log.txt
# Android system synthesizes a stationary long touch on the actual first text row.
adb shell input keyevent 4
sleep 1
adb shell input swipe 150 150 150 150 850
sleep 1
adb logcat -d -s AH_TERMINAL_QA:I > shots/terminal-webview-log.txt
grep -q TERMINAL_QA_PASS_LONG_PRESS shots/terminal-webview-log.txt
adb exec-out screencap -p > shots/09-terminal-android-selection.png
# Verify the very same native WebView and xterm recompute PTY rows when
# the actual parent allocation shrinks and expands again.
for i in $(seq 1 20); do
  adb logcat -d -s AH_TERMINAL_QA:I > shots/terminal-webview-log.txt
  if grep -q TERMINAL_QA_PASS_RESIZE shots/terminal-webview-log.txt; then break; fi
  if grep -q TERMINAL_QA_FAIL shots/terminal-webview-log.txt; then cat shots/terminal-webview-log.txt; exit 1; fi
  sleep 1
done
grep -q TERMINAL_QA_PASS_RESIZE shots/terminal-webview-log.txt
adb exec-out screencap -p > shots/10-terminal-android-restored.png
adb shell am force-stop ai.agenthub.terminalqa
