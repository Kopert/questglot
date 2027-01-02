# Testing on KDE without touching the desktop

Shortcuts on KDE depend on things that automated tests cannot stand in for: KDE's question, its own list of shortcuts, and how it treats an app
that was restarted or updated. `tools/kde-test` tries them with the packaged app in a Plasma session of its own, on an invisible screen,
with its own home folder, settings and D-Bus. Nothing of the real desktop is read or changed, and Claude Code is the stand-in of the tests.

It does not replace the user's test on a real desktop: keys are sent by a program, and there is no real game.

## Running it

    npm run dist:linux
    NEW=dist/Questglot-x.y.z.AppImage tools/kde-test/session.sh key-changed-in-kde
    OLD=~/Questglot-0.1.0.AppImage NEW=dist/Questglot-x.y.z.AppImage tools/kde-test/session.sh update-accept

`OLD` is needed by the scenarios that begin with an older version; get one from the releases. A run takes under a minute, and two can run at the
same time. It prints a line per check and ends with "Passed" or "FAILED". Pictures and the full log are in `dist/kde-test/<scenario>`, or
in the folder given as `OUT`. `LIMIT` is the longest time in seconds, 90 unless set.

It needs a computer with Plasma 6 on Wayland, PipeWire with WirePlumber, Spectacle, Python 3 and Node.js. The script says what is missing.

| Scenario | Shows that |
|---|---|
| `update-accept` | after an update that adds an action, KDE asks once and all keys work, also after a restart. Needs an `OLD` without Redo, so 0.1.0. |
| `update-decline` | the keys from before keep working when the user declines, and KDE does not ask again. Needs the same `OLD`. |
| `key-changed-in-kde` | a key changed in KDE's settings is used and saved |
| `on-top` | "On top" is remembered, also when KDE does not answer at one start |
| `on-top-dialogs` | with "On top", KDE's own windows open in front, and other windows are behind the app afterwards. Only the pictures show this. |
| `moved` | KDE's menu entry starts the app at its new place after the AppImage was moved and started there once |
| `start-while-quitting` | the app comes back when it is started while it still quits |

## Writing a scenario

A file in `tools/kde-test/scenarios` with one line per start of the app: `run <label> old|new <step>...`
With `new-without-kwin` in place of `new`, KDE does not answer calls for "On top" until the step `kwin~back`.

| Step | Does |
|---|---|
| `set~<action>~<key>` | Sets a shortcut in the app, such as `set~redo~Control+9`. Without a key it is removed. |
| `accept`, `decline` | Clicks OK or Cancel in KDE's question. The places are fixed in `drive.ts`; look at a picture if a new Plasma moved them. |
| `press~<keys>` | Presses real keys, such as `press~CTRL+7`. Known keys are in `input.py`. |
| `kde-key~<action>~<number>` | Changes a key the way KDE's settings do. The numbers are KDE's; `src/main/platform/kde-keys.ts` explains them. |
| `presses~<action>~<n>` | Checks how many presses arrived since this start |
| `key~<action>~<key>`, `saved~<action>~<key>` | Checks the key that the app shows, or has saved |
| `on-top~on`, `on-top~off` | Switches "On top" in the app |
| `state~<name>~<value>` | Checks a plain value of the app's state, such as `state~onTop~true` |
| `click-button~<text>` | Clicks a button in the app's window |
| `folder` | Opens the window for choosing the folder of the login |
| `other-window` | Opens a window of another program, Konsole |
| `stream` | Makes the app believe that a game window is chosen |
| `picture~<name>` | Takes a picture of the screen |
| `wait~<ms>` | Waits |

Look at the pictures as well: a click that hits nothing is not noticed by itself.

## Window tests on an invisible screen

`tools/kde-test/e2e.sh` builds the app and runs the tests of `npm run e2e` without opening windows on the desktop. It takes the same arguments,
such as `tools/kde-test/e2e.sh window`.
