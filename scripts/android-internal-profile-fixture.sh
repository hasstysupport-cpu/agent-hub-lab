#!/usr/bin/env bash
# Generates a separate TEST APK in the disposable CI build; the application
# manifest, release TLS/WebView settings, and JS bundle remain unchanged.
set -euo pipefail
ROOT=apps/mobile/android/app
test -f "$ROOT/build.gradle"
test -f "$ROOT/src/main/java/ai/agenthub/app/AgentHubPreviewPackage.java"
mkdir -p "$ROOT/src/androidTest/java/ai/agenthub/app"
cp scripts/AgentHubProfileInstrumentation.java "$ROOT/src/androidTest/java/ai/agenthub/app/AgentHubProfileInstrumentation.java"
cat >> "$ROOT/build.gradle" <<'GRADLE'

// Internal Android QA only; instrumentation package is never delivered.
android {
  defaultConfig {
    testInstrumentationRunner "androidx.test.runner.AndroidJUnitRunner"
  }
  testBuildType "release"
}
dependencies {
  androidTestImplementation "androidx.test:runner:1.6.2"
  androidTestImplementation "androidx.test.ext:junit:1.2.1"
}
GRADLE
