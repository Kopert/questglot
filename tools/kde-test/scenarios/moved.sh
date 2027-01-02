# The app is started from KDE's menu entry, moved, started once from its new place, and then from the menu entry again.
first=$KT_ROOT/home/apps/Questglot.AppImage
second=$KT_ROOT/home/moved/Questglot.AppImage
mkdir -p "$KT_ROOT/home/moved"
cp "$KT_NEW" "$first"; chmod +x "$first"
# The ID of the running app that came from this AppImage.
from() { local pid; for pid in $(pgrep -f -- "questglot"); do grep -qzxF "APPIMAGE=$1" "/proc/$pid/environ" 2>/dev/null && { echo "$pid"; return 0; }; done; return 1; }
# check <what> <AppImage>   Waits until it runs, then closes it.
check() {
  local pid
  for _ in $(seq 40); do pid=$(from "$2") && break; sleep 0.25; done
  if [ -n "$pid" ]; then echo "= ok     $1"; else echo "= FAILED $1"; return; fi
  sleep 2.5
  pid=$(from "$2") && kill "$pid"
  for _ in $(seq 40); do from "$2" >/dev/null || break; sleep 0.25; done
}
menu() { timeout 10 kstart --application io.github.kopert.questglot; }
"$first" --ozone-platform=wayland & check "started from its first place" "$first"
menu; check "the menu entry starts it there" "$first"
mv "$first" "$second"
"$second" --ozone-platform=wayland & check "started from its new place" "$second"
menu; check "the menu entry starts it at the new place" "$second"
