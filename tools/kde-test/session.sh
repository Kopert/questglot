#!/bin/bash
# Runs a scenario with a packaged app in a Plasma session of its own, on an invisible screen. See docs/kde-testing.md.
#   NEW=dist/Questglot-x.y.z.AppImage [OLD=older.AppImage] tools/kde-test/session.sh <scenario>
set -u
here=$(cd "$(dirname "$0")" && pwd)
name=${1:?Usage: NEW=<AppImage> [OLD=<AppImage>] $0 <scenario>}
scenario=$here/scenarios/$name.sh
new=$(realpath -e "${NEW:?Set NEW to the AppImage to test}") || exit 2
old=${OLD:+$(realpath -e "$OLD")}
[ -f "$scenario" ] || { echo "There is no scenario $scenario"; exit 2; }
if grep -q '^run [^ ]* old' "$scenario" && [ -z "$old" ]; then echo "This scenario needs OLD, an older AppImage"; exit 2; fi
portal=/usr/lib/xdg-desktop-portal-kde
[ -x "$portal" ] || portal=$(find /usr/lib /usr/libexec -name xdg-desktop-portal-kde -type f 2>/dev/null | head -1)
for program in dbus-run-session kwin_wayland pipewire wireplumber gdbus spectacle python3 node; do
  command -v "$program" >/dev/null || { echo "Missing program: $program"; exit 2; }
done
[ -n "$portal" ] || { echo "Missing program: xdg-desktop-portal-kde"; exit 2; }

export KT_OUT=${OUT:-$here/../../dist/kde-test/$name}
mkdir -p "$KT_OUT"; KT_OUT=$(realpath "$KT_OUT")
# Everything the session writes stays in here: home, settings, sockets and the data of the app.
root=$(mktemp -d); chmod 700 "$root"
trap 'rm -rf "$root"' EXIT
export KT_HERE=$here KT_ROOT=$root KT_NEW=$new KT_OLD=$old KT_SCENARIO=$scenario KT_PORT=$((20000 + RANDOM % 20000)) KT_PORTAL=$portal
mkdir -p "$root/home"
node "$here/drive.ts" prepare || exit 1

env -u DISPLAY -u WAYLAND_DISPLAY HOME="$root/home" XDG_RUNTIME_DIR="$root" XDG_CONFIG_HOME="$root/home/.config" XDG_DATA_HOME="$root/home/.local/share" \
  XDG_CACHE_HOME="$root/home/.cache" XDG_SESSION_TYPE=wayland XDG_CURRENT_DESKTOP=KDE KDE_FULL_SESSION=true QT_QPA_PLATFORM=wayland KWIN_WAYLAND_NO_PERMISSION_CHECKS=1 \
  timeout -k 3 "${LIMIT:-90}" dbus-run-session -- kwin_wayland --virtual --xwayland --width 1900 --height 1000 --socket questglot-test \
  --exit-with-session "bash $here/inside.sh" > "$KT_OUT/log.txt" 2>&1
# Lines of the report start with "= ", everything else is noise of the session.
grep -a '^= ' "$KT_OUT/log.txt" | cut -c3-
if grep -qa '^= finished' "$KT_OUT/log.txt" && ! grep -qa '^= FAILED' "$KT_OUT/log.txt"; then echo "Passed. Pictures and log: $KT_OUT"; else echo "FAILED. Pictures and log: $KT_OUT"; exit 1; fi
