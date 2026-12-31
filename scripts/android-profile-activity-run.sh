#!/usr/bin/env bash
set -Eeuo pipefail
phase=install
fail() { code=$?; trap - ERR; echo "PROFILE_ACTIVITY_QA_FAILED phase=$phase code=$code"; timeout 10 adb devices -l || true; timeout 10 adb shell getprop sys.boot_completed || true; timeout 12 adb shell dumpsys webviewupdate | head -30 || true; timeout 10 adb logcat -d -s AH_NATIVE_PROFILE_QA:I AgentHubPreview:D '*:S' || true; exit "$code"; }
trap fail ERR
APK="$RUNNER_TEMP/agenthub-profile-fixture/app/build/outputs/apk/debug/app-debug.apk"
test -s "$APK"
timeout --kill-after=5s 45s adb install -r "$APK"
phase=activity
timeout --kill-after=5s 15s adb shell am start -W -n ai.agenthub.profileqa/.AndroidProfileActivity
phase=check
for i in $(seq 1 45); do
  timeout --kill-after=5s 10s adb logcat -d -s AH_NATIVE_PROFILE_QA:I AgentHubPreview:D '*:S' > "$RUNNER_TEMP/profile-activity-qa.log"
  if grep -q PROFILE_QA_FAIL "$RUNNER_TEMP/profile-activity-qa.log"; then cat "$RUNNER_TEMP/profile-activity-qa.log"; false; fi
  if grep -q ANDROID_NATIVE_PROFILE_ACTIVITY_PASS "$RUNNER_TEMP/profile-activity-qa.log"; then break; fi
  sleep 1
done
cat "$RUNNER_TEMP/profile-activity-qa.log"
grep -q PROFILE_QA_CAPABILITIES "$RUNNER_TEMP/profile-activity-qa.log"
grep -q 'multi_profile=true document_start=true' "$RUNNER_TEMP/profile-activity-qa.log"
grep -q PROFILE_QA_COOKIE_ISOLATION_PASS "$RUNNER_TEMP/profile-activity-qa.log"
grep -q PROFILE_QA_DOCUMENT_START_PASS "$RUNNER_TEMP/profile-activity-qa.log"
grep -q PROFILE_QA_OWNED_CLEANUP_PASS "$RUNNER_TEMP/profile-activity-qa.log"
grep -q ANDROID_NATIVE_PROFILE_ACTIVITY_PASS "$RUNNER_TEMP/profile-activity-qa.log"
timeout --kill-after=5s 20s adb uninstall ai.agenthub.profileqa
echo 'ANDROID_PROFILE_ACTIVITY_QA_COMPLETE'
