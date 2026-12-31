#!/bin/bash
# Runs the window tests on an invisible screen, so that they do not disturb the desktop. Takes the same arguments as "playwright test".
set -u
cd "$(dirname "$0")/../.." || exit 2
npm run build > /dev/null || exit 1
root=$(mktemp -d); chmod 700 "$root"
trap 'rm -rf "$root"' EXIT
{ printf 'npx --no-install playwright test'; [ $# -gt 0 ] && printf ' %q' "$@"; printf ' > %q 2>&1; echo $? > %q\n' "$root/out.txt" "$root/code"; } > "$root/tests.sh"
env -u DISPLAY -u WAYLAND_DISPLAY XDG_RUNTIME_DIR="$root" XDG_CONFIG_HOME="$root/config" XDG_SESSION_TYPE=x11 QT_QPA_PLATFORM=wayland \
  timeout -k 3 "${LIMIT:-180}" dbus-run-session -- kwin_wayland --virtual --xwayland --width 1600 --height 1000 --socket questglot-e2e \
  --exit-with-session "bash $root/tests.sh" > "$root/kwin.txt" 2>&1
cat "$root/out.txt" 2>/dev/null || cat "$root/kwin.txt"
exit "$(cat "$root/code" 2>/dev/null || echo 1)"
