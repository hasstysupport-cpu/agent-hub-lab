#!/usr/bin/env bash
set -Eeuo pipefail
FIXTURE="$RUNNER_TEMP/agenthub-profile-fixture"
SOURCE=apps/mobile/plugins/native/AgentHubPreviewPackage.java
test "$(git hash-object "$SOURCE")" = ce9e8ceb262d31aa58e5f9e88857b18cb48997eb
mkdir -p "$FIXTURE/app/src/main/java/ai/agenthub/profileqa"
export FIXTURE SOURCE
python3 - <<'PY'
import hashlib, os, pathlib
src=pathlib.Path(os.environ['SOURCE']).read_text()
a=src.index(' static boolean supported()')
b=src.index(' @Override public List<NativeModule>',a)
block=src[a:b]
assert all(x in block for x in ('static boolean supported()', 'static void sweepStaleProfiles()', 'static void clearOwnedProfile(Profile owned,String expected)'))
prefix='''package ai.agenthub.profileqa;
import android.webkit.CookieManager;
import android.util.Log;
import androidx.webkit.ProfileStore;
import androidx.webkit.Profile;
import androidx.webkit.WebViewFeature;
import java.util.ArrayList;
final class ProfileHelper {
'''
out=pathlib.Path(os.environ['FIXTURE'])/'app/src/main/java/ai/agenthub/profileqa/ProfileHelper.java'
out.write_text(prefix+block+'}\n')
assert out.read_text()[len(prefix):-2]==block
print("EXACT_RELEASE_HELPER_SHA256",hashlib.sha256(block.encode()).hexdigest(),flush=True)
PY
cp scripts/AndroidProfileActivity.java "$FIXTURE/app/src/main/java/ai/agenthub/profileqa/"
cat > "$FIXTURE/settings.gradle" <<'GRADLE'
pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS); repositories { google(); mavenCentral() } }
rootProject.name="AgentHubProfileFixture"
include(":app")
GRADLE
cat > "$FIXTURE/build.gradle" <<'GRADLE'
plugins { id 'com.android.application' version '9.2.1' apply false }
GRADLE
cat > "$FIXTURE/gradle.properties" <<'PROPERTIES'
android.useAndroidX=true
org.gradle.jvmargs=-Xmx2g -Dfile.encoding=UTF-8
PROPERTIES
cat > "$FIXTURE/app/build.gradle" <<'GRADLE'
plugins { id 'com.android.application' }
android {
 namespace 'ai.agenthub.profileqa'
 compileSdk 36
 defaultConfig { applicationId 'ai.agenthub.profileqa'; minSdk 24; targetSdk 36; versionCode 1; versionName '1.0' }
 compileOptions { sourceCompatibility JavaVersion.VERSION_17; targetCompatibility JavaVersion.VERSION_17 }
}
dependencies { implementation 'androidx.webkit:webkit:1.12.1' }
GRADLE
cat > "$FIXTURE/app/src/main/AndroidManifest.xml" <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
 <application android:label="Internal profile fixture" android:allowBackup="false" android:theme="@android:style/Theme.Material.NoActionBar">
  <activity android:name=".AndroidProfileActivity" android:exported="true"/>
 </application>
</manifest>
XML
