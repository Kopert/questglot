#!/bin/bash
# Started by session.sh inside the separate session.
export WAYLAND_DISPLAY=questglot-test
dbus-update-activation-environment WAYLAND_DISPLAY HOME XDG_RUNTIME_DIR XDG_CONFIG_HOME XDG_DATA_HOME QT_QPA_PLATFORM XDG_CURRENT_DESKTOP XDG_SESSION_TYPE KDE_FULL_SESSION
pipewire & sleep 0.5
wireplumber & sleep 1
"$KT_PORTAL" & sleep 1.5
mkdir -p "$KT_ROOT/home/apps" "$KT_ROOT/bin"
KT_GDBUS=$(command -v gdbus)
export KT_GDBUS PATH="$KT_ROOT/bin:$PATH"
printf '#!/bin/bash\n[ -e "$KT_ROOT/no-kwin" ] && exit 1\nexec "$KT_GDBUS" "$@"\n' > "$KT_ROOT/bin/gdbus"
chmod +x "$KT_ROOT/bin/gdbus"

# run <label> old|new <step>...   Starts that version in the same place, does the steps, and closes it.
run() {
  local label=$1 version=$2 app=$KT_ROOT/home/apps/Questglot.AppImage pid
  shift 2
  # A gdbus that fails stands for KDE not answering. It fails as long as the file exists.
  [ "$version" = new-without-kwin ] && touch "$KT_ROOT/no-kwin"
  if [ "$version" = old ]; then cp "$KT_OLD" "$app"; else cp "$KT_NEW" "$app"; fi
  chmod +x "$app"
  FAKE_CLAUDE=$KT_ROOT/mode FAKE_CLAUDE_LOG=$KT_ROOT/log "$app" --ozone-platform=wayland --user-data-dir="$KT_ROOT/data" --remote-debugging-port="$KT_PORT" &
  local started=$!
  node "$KT_HERE/drive.ts" steps "$label" "$@" || echo "= FAILED $label"
  pid=$(pgrep -o -f -- "--user-data-dir=$KT_ROOT/data")
  [ -n "$pid" ] && kill "$pid"
  wait "$started"
  sleep 0.7
}
# shellcheck source=/dev/null
. "$KT_SCENARIO"
echo "= finished"
