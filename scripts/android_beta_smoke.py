import re, subprocess, time, xml.etree.ElementTree as ET
from pathlib import Path

PACKAGE = "ai.agenthub.app"
OUT = Path("shots")
OUT.mkdir(exist_ok=True)

def adb(*args):
    return subprocess.check_output(["adb", *args], timeout=35)

def tree():
    adb("shell", "uiautomator", "dump", "/sdcard/agenthub-qa.xml")
    data = adb("shell", "cat", "/sdcard/agenthub-qa.xml")
    return ET.fromstring(data[data.find(b"<?xml"):])

def find(text, timeout=40, class_name=None, enabled=None):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        for node in tree().iter("node"):
            if (text in (node.attrib.get("text", ""), node.attrib.get("content-desc", ""))
                and (class_name is None or node.attrib.get("class") == class_name)
                and (enabled is None or node.attrib.get("enabled") == str(enabled).lower())):
                return node
        time.sleep(1)
    raise AssertionError("Expected UI not visible: " + text)

def tap(text, class_name=None, enabled=None):
    n = find(text, class_name=class_name, enabled=enabled)
    bounds = [int(v) for v in re.findall(r"\d+", n.attrib["bounds"])]
    x = (bounds[0] + bounds[2]) // 2
    y = (bounds[1] + bounds[3]) // 2
    adb("shell", "input", "tap", str(x), str(y))

def shot(name):
    (OUT / (name + ".png")).write_bytes(adb("exec-out", "screencap", "-p"))
    dump = tree()
    (OUT / (name + ".xml")).write_text(ET.tostring(dump, encoding="unicode"))
    print("VERIFIED SCREEN:", name, flush=True)

try:
    adb("shell", "monkey", "-p", PACKAGE, "-c", "android.intent.category.LAUNCHER", "1")
    for index, title in enumerate(["Start with your code.", "A real terminal. In your pocket.", "More room to work.", "Pick up where you left off."], start=1):
        find(title)
        shot(f"0{index}-intro")
        if index < 4:
            tap("Next")
    tap("Connect GitHub")
    find("Connect your GitHub account")
    shot("05-login")
    # A deliberately invalid test string only; never use real credentials in public CI.
    tap("Personal access token", class_name="android.widget.EditText", enabled=True)
    adb("shell", "input", "text", "invalid-test-token")
    field = find("Personal access token", class_name="android.widget.EditText", enabled=True)
    assert field.attrib.get("text") != "github_pat_… / ghp_…", "Token field did not change"
    shot("06-token-entered")
    ime = adb("shell", "dumpsys", "input_method").decode(errors="replace")
    if re.search(r"(?:mInputShown|mIsInputViewShown|isInputViewShown)=true", ime):
        adb("shell", "input", "keyevent", "4")
    find("Connect your GitHub account")
    tap("Connect", class_name="android.widget.Button", enabled=True)
    find("This token is invalid, revoked, or expired.", 45)
    shot("07-invalid-token")
    # Legal pages must be accessible to a signed-out user, in both languages.
    adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", "agenthub:///legal/terms", PACKAGE)
    find("Terms of Use")
    find("Pre-release review draft")
    shot("08-terms-en")
    tap("العربية")
    find("شروط الاستخدام")
    shot("09-terms-ar")
    adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", "agenthub:///legal/privacy", PACKAGE)
    find("Privacy Policy")
    shot("10-privacy-en")
    tap("العربية")
    find("سياسة الخصوصية")
    shot("11-privacy-ar")
    print("ANDROID_SMOKE_PASS", flush=True)
except Exception:
    shot("99-failure")
    raise
finally:
    (OUT / "app-logcat.txt").write_bytes(adb("logcat", "-d", "-t", "1000", "AndroidRuntime:E", "ReactNativeJS:E", "*:S"))
