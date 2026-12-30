# Desktop framebuffer smoke test

Standalone CI experiment for an authenticated, fixed-loopback RFB/noVNC viewer. The job starts a disposable graphical X server and a dummy GUI, verifies framebuffer and mouse/keyboard interactions through the HTTPS/WSS relay, then removes the processes and ephemeral credentials. The test does not provide remote access, public tunnels, or a persistent desktop service. No mobile app source, project data, account credentials, or APK build are included.

Run on an authorized Linux machine with the listed CI dependencies and explicitly opt in with AGENT_HUB_AUTHORIZED_DESKTOP_SMOKE=1. The CI result is evidence for this harness only, not production or native Android verification.

The vendored noVNC modules retain their original license and copyright files in viewer/. Backend uses ws; test-only dependency is Playwright.
