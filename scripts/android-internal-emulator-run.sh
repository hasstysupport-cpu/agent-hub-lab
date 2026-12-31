#!/usr/bin/env bash
# Bounded real emulator smoke. No provider login, no release distribution.
set -Eeuo pipefail
phase=initial
diagnostics() {
  local code="$?"
  trap - ERR
  echo "ANDROID_QA_FAILED phase=$phase code=$code"
  # Status diagnostics only: no raw WebView/ReactNative/provider logs.
  timeout --kill-after=2s 8s adb devices -l || true
  timeout --kill-after=2s 8s adb shell getprop sys.boot_completed || true
  timeout --kill-after=2s 8s adb shell getprop ro.build.version.sdk || true
  timeout --kill-after=2s 10s adb shell dumpsys webviewupdate | head -40 || true
  df -h / || true
  free -m || true
  exit "$code"
}
trap diagnostics ERR
run_phase() {
  phase="$1"; local seconds="$2"; shift 2
  echo "ANDROID_QA_PHASE_START $phase timeout=${seconds}s"
  timeout --kill-after=10s "${seconds}s" "$@"
  echo "ANDROID_QA_PHASE_PASS $phase"
}
run_phase adb_ready 15 adb shell getprop sys.boot_completed
run_phase release_install 50 adb install -r apps/mobile/android/app/build/outputs/apk/release/app-release.apk
run_phase release_clear 15 adb shell pm clear ai.agenthub.app
run_phase original_app_smoke 140 python3 scripts/android_beta_smoke.py
run_phase existing_display_guard 100 python3 scripts/android-internal-display-guard.py
run_phase terminal_native_fixture 120 bash scripts/terminal-android-smoke.sh
run_phase instrumentation_install 50 adb install -r apps/mobile/android/app/build/outputs/apk/androidTest/release/app-release-androidTest.apk
run_phase release_stop 15 adb shell am force-stop ai.agenthub.app
phase=native_profile_instrumentation
echo "ANDROID_QA_PHASE_START $phase timeout=150s"
timeout --kill-after=10s 150s adb shell am instrument -w -r -e class ai.agenthub.app.AgentHubProfileInstrumentation ai.agenthub.app.test/androidx.test.runner.AndroidJUnitRunner | tee /tmp/agenthub-profile-instrumentation.txt
grep -Eq 'OK \([0-9]+ tests?\)' /tmp/agenthub-profile-instrumentation.txt
if grep -Eq 'FAILURES|INSTRUMENTATION_FAILED' /tmp/agenthub-profile-instrumentation.txt; then echo 'Android instrumentation reported failure'; exit 1; fi
echo "ANDROID_QA_PHASE_PASS $phase"
echo 'ANDROID_INTERNAL_QA_ALL_PHASES_PASS'
