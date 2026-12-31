# The app is started while it still quits: the new start gives way to the old one, which starts the app again when it has ended.
app=$KT_ROOT/home/apps/Questglot.AppImage
cp "$KT_NEW" "$app"; chmod +x "$app"
start() { FAKE_CLAUDE=$KT_ROOT/mode FAKE_CLAUDE_LOG=$KT_ROOT/log "$1" --ozone-platform=wayland --user-data-dir="$KT_ROOT/data" --remote-debugging-port="$KT_PORT"; }
running() { readlink "$KT_ROOT/data/SingletonLock" | sed 's/.*-//'; }
start "$app" &
node "$KT_HERE/drive.ts" steps first set~capture~Control+7 accept stream press~CTRL+7 presses~capture~1
first=$(running)
# A window that does not answer keeps a capture waiting, and so the app from quitting at once.
renderer=$(pgrep -f -- "--type=renderer.*$KT_ROOT/data" | head -1)
kill -STOP "$renderer"
python3 "$KT_HERE/input.py" "key CTRL+7"
sleep 0.2
# Run from the files that the first one unpacked, or it would come too late: quitting takes two seconds at most.
program=$(readlink "/proc/$first/exe")
kill "$first"
timeout 20 env APPIMAGE="$app" bash -c "$(declare -f start); start '$program'"
code=$?; [ $code = 0 ] && echo "= ok     the second start gave way" || echo "= FAILED the second start did not give way ($code)"
kill -CONT "$renderer" 2>/dev/null
sleep 6
second=$(running)
# The debugging port still belongs to the first one, so only a picture shows the new window.
spectacle -b -n -f -o "$KT_OUT/again.png"
if [ -n "$second" ] && [ "$second" != "$first" ] && kill "$second"; then echo "= ok     the app is running again"; else echo "= FAILED the app did not start again"; fi
sleep 1.5
