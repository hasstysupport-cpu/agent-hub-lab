"""Signed-out Android release route guard. Synthetic session ID, no real account.
This proves only no-auth UI fail-closed, not native issuer/Internet behavior."""
import subprocess,time,xml.etree.ElementTree as ET
PACKAGE='ai.agenthub.app'
SID='a'*32
def adb(*args):
    return subprocess.check_output(['adb',*args],timeout=40).decode(errors='replace')
def texts():
    adb('shell','uiautomator','dump','/sdcard/agenthub-guard.xml')
    raw=adb('shell','cat','/sdcard/agenthub-guard.xml')
    return {s for n in ET.fromstring(raw[raw.index('<?xml'):]).iter('node') for s in [n.get('text',''),n.get('content-desc','')] if s}
def verify(route,expected,forbidden):
    adb('shell','am','start','-W','-a','android.intent.action.VIEW','-d','agenthub:///'+route+'/'+SID,PACKAGE)
    end=time.monotonic()+45
    while time.monotonic()<end:
        t=texts()
        assert not (t&forbidden), 'Unverified signed-out route claimed connected'
        if t&expected:
            print('ANDROID_RELEASE_SIGNED_OUT_GUARD_PASS',route,flush=True)
            return
        time.sleep(1)
    raise AssertionError('Expected signed-out route guard not reached: '+route)
login={'Connect your GitHub account','اربط حساب GitHub','ربط حساب GitHub','Start with your code.'}
verify('web-ui',login|{'No live web view','واجهة الويب مش متاحة','The session credential is unavailable on this device.'},{'View loaded','تم تحميل العرض','Original OpenCode interface'})
verify('desktop',login|{'Desktop unavailable','سطح المكتب غير متاح'},{'Window control','Window video only','VNC connected','تحكم بالنافذة','صورة النافذة فقط'})
