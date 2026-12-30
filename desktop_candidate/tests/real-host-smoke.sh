#!/usr/bin/env bash
# A bounded LOCAL CI smoke of actual graphical desktop input. Not a VPS service.
# Install legitimate Linux packages first, run only on an owner-authorized host.
set -euo pipefail
if [[ "${AGENT_HUB_AUTHORIZED_DESKTOP_SMOKE:-}" != "1" ]]; then
  echo 'Set AGENT_HUB_AUTHORIZED_DESKTOP_SMOKE=1 only for an authorized disposable local/CI host.' >&2; exit 2
fi
for command in Xtigervnc xauth xset xsetroot openbox xterm openssl python3 node; do command -v "$command" >/dev/null || { echo "Missing dependency: $command" >&2; exit 2; }; done
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
temp="$(mktemp -d -t agenthub-real-desktop.XXXXXX)"
chmod 700 "$temp"
out="${DESKTOP_SMOKE_OUTPUT:-$root/real-desktop-smoke-output}"
mkdir -p "$out" "$temp/home" "$temp/runtime" "$temp/config" "$temp/cache" "$temp/workspace"
chmod 700 "$temp/runtime"
pids=()
cleanup(){ for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done; rm -rf "$temp"; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
display=':97'
[[ ! -e /tmp/.X11-unix/X97 && ! -e /tmp/.X97-lock ]] || { echo 'Display :97 in use; abort rather than risk another desktop'; exit 2; }
# A real X server needs UNIX sockets; fail rather than trying to circumvent a
# host restriction. This probe creates an isolated temporary local socket.
python3 - "$temp" <<'PY'
import os,socket,sys
p=sys.argv[1]+'/socket-probe'
with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as s:
 s.bind(p)
os.unlink(p)
PY
# Two ephemeral TCP ports in loopback only. No public listener or tunnel.
read -r vncPort httpsPort < <(python3 - <<'PY'
import socket
a=socket.socket();b=socket.socket();a.bind(('127.0.0.1',0));b.bind(('127.0.0.1',0))
print(a.getsockname()[1],b.getsockname()[1]);a.close();b.close()
PY
)
touch "$temp/Xauthority"
xauth -f "$temp/Xauthority" add "$display" . "$(openssl rand -hex 16)"
export PLAYWRIGHT_BROWSERS_PATH="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}"
export DISPLAY="$display" XAUTHORITY="$temp/Xauthority" HOME="$temp/home" XDG_RUNTIME_DIR="$temp/runtime" XDG_CONFIG_HOME="$temp/config" XDG_CACHE_HOME="$temp/cache"
# Local-only test VNC security is protected by isolated loopback, ephemeral
# process lifetime and the HTTPS gateway token. Never copy this none-auth
# configuration onto an externally reachable server.
Xtigervnc "$display" -localhost yes -SecurityTypes None -rfbport "$vncPort" -geometry 1024x650 -depth 24 -nolisten tcp -auth "$XAUTHORITY" > "$out/xvnc.log" 2>&1 &
xpid=$!;pids+=("$xpid")
for i in $(seq 1 50);do if xset q >/dev/null 2>&1;then break;fi;sleep .2;done
xset q >/dev/null 2>&1 || { echo 'Actual X server unavailable' >&2;exit 1; }
xsetroot -solid '#27364a'
openbox --sm-disable > "$out/openbox.log" 2>&1 & pids+=("$!")
sleep 1
xterm -fa 'DejaVu Sans Mono' -fs 11 -geometry 60x23+24+65 -title 'Agent Hub · sample terminal' -e bash --noprofile --norc > "$out/xterm.log" 2>&1 & pids+=("$!")
DESKTOP_SMOKE_WORKSPACE="$temp/workspace" python3 "$root/tests/real-host-demo.py" > "$out/gui.log" 2>&1 & pids+=("$!")
for i in $(seq 1 40);do [[ -f "$temp/workspace/coords.json" ]] && break;sleep .25;done
[[ -f "$temp/workspace/coords.json" ]] || { echo 'Actual GUI did not initialize' >&2;exit 1; }
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$temp/key.pem" -out "$temp/cert.pem" -days 1 -subj '/CN=127.0.0.1' -addext 'subjectAltName=IP:127.0.0.1' >/dev/null 2>&1
DESKTOP_SMOKE_WORKSPACE="$temp/workspace" DESKTOP_SMOKE_TLS="$temp" DESKTOP_SMOKE_OUTPUT="$out" DESKTOP_SMOKE_VNC_PORT="$vncPort" DESKTOP_SMOKE_HTTPS_PORT="$httpsPort" DESKTOP_SMOKE_XVNC_PID="$xpid" node "$root/tests/real-host-smoke.mjs"

