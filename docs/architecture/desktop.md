# Desktop: capture, shortcuts, URLs

`src/main/platform` holds what differs between systems. `detectDesktop` tells Wayland and KDE apart.
[Testing on KDE](../kde-testing.md) shows how to try shortcuts without touching the desktop.

## Capture

The window of the app keeps a video stream of the game (`src/renderer/stream.ts`). A capture is its current frame, so a press costs no new stream
and a game that stands still still has a picture.

- **Wayland:** the system shows its own picker. The app does not learn which window was chosen.
- **Windows and X11:** the app shows a list. Whole screens come last, for games in exclusive fullscreen, which are not listed as windows.
- A window is chosen once per start. When it closes, the app says so.
- PNGs are encoded in a worker: Chromium encodes a canvas on the page only when idle, which took over a second after a click.
- The app waits at most 5 seconds for a picture.

**Cropping:** on Windows, a PowerShell script measures the title bar, menu bar and borders (`window-frame.ts`), and they are cut off when the size matches.
On Linux the desktop does not tell, so the user crops by hand, per game. Both add up.

## Shortcuts

There are none until the user sets them. `src/shared/accelerator.ts` decides what can be chosen: no Ctrl+Alt+F1 to F12 on Linux, which switch
the console, and no plain or Shift-only keys, which would take a typing key from every program.

A system's word that a shortcut works is not trusted. The settings light up when a press arrives, and while they are in front a press does
nothing else.

**Windows, X11 and other desktops** use Electron's global shortcuts (`src/main/shortcuts.ts`). Some Wayland desktops do not support them; URLs work there.

**KDE on Wayland** (`kde-shortcuts.ts`): the app registers one named shortcut per action itself, over its own small D-Bus client (`dbus.ts`).
Electron does not bind shortcuts again that KDE still lists, and KDE ignores those after a restart of the app.

- KDE accepts shortcuts only from an app with a desktop entry, which the packaged app writes before it first talks to the system.
- KDE asks once for all, and once more when a new version adds an action. Until that is answered, no shortcut arrives. After either
  answer the existing ones work. A refusal is remembered.
- KDE's own list counts: a key changed in its settings is taken over.
- Before setting a key, the app asks whether another program has it, because KDE gives the same key to two programs without a word.
- KDE goes by the typed character: Ctrl+Shift+8 is `Ctrl+*` on a US keyboard.
- When a portal service restarts, the app binds again.

## URLs

Off by default (`src/main/url-server.ts`). `http://127.0.0.1:<port>/<secret>/<action>`, GET only, on this computer only. The secret and the
check of the Host header keep websites from triggering captures. An action that could not run answers 409 with the reason.

## On top

Electron's setting on Windows and X11. On KDE Wayland it does nothing although it says otherwise, so a small KWin script is used that changes only
this window. On other Wayland desktops the checkbox is disabled with an explanation.

The settings hold what the user wants, `state.onTop` how the window is. When KDE does not do it, the window says so and offers to try again, and the next
start tries it too.

On Wayland, a window that KDE opens for the app, such as the one for choosing what to capture, does not know that it belongs to the app and would open
behind it. Whatever can open one goes through `Controller.behindDialog`, which takes the app from the top until it is closed.

## Starting twice

Only one copy runs per data folder; a second start brings the first window forward. If the first one is already quitting, it starts the app again when
everything is saved. This is `startAgain` in `src/main/main.ts` and not `app.relaunch`, which does nothing in an AppImage.

## Login

"Log in" opens a terminal with `claude auth login` for the chosen folder (`terminal.ts`). Without a known terminal program, the app shows
the command to copy.
