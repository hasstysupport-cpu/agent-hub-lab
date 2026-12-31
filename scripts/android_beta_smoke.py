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

def find(text, timeout=40):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        for node in tree().iter("node"):
            if text in (node.attrib.get("text", ""), node.attrib.get("content-desc", "")):
                return node
        time.sleep(1)
    raise AssertionError("Expected UI not visible: " + text)

def tap(text):
    n = find(text)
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
    tap("Personal access token")
    adb("shell", "input", "text", "invalid-test-token")
    adb("shell", "input", "keyevent", "4")
    tap("Connect")
    find("This token is invalid, revoked, or expired.", 45)
    shot("06-invalid-token")
    print("ANDROID_SMOKE_PASS", flush=True)
finally:
    (OUT / "app-logcat.txt").write_bytes(adb("logcat", "-d", "-t", "1000", "AndroidRuntime:E", "ReactNativeJS:E", "*:S"))
