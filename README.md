# Questglot

**This application is developed by AI agents.**

Questglot captures a game window, translates the text in it with Claude, and shows the translation beside the game or
drawn over the picture. It is meant for playing games in languages you don't read, on Windows and Linux.

- Capture the chosen game window with a button, a keyboard shortcut or a local URL, such as from a Stream Deck.
- Read the original text and its translation below the picture, or see the translation drawn over the picture.
- Names and story are remembered for each game, while Claude is sent only a short summary.
- Use a Claude account you choose for it, and see how much of its limits you have used.

Questglot is not made or endorsed by Anthropic.

## Setup

1. Install [Claude Code](https://claude.com/claude-code). You need a Claude account that can use it. On Windows, use its
   normal installer or a current version from npm.
2. Get Questglot from the [releases](https://github.com/Kopert/questglot/releases):
   - **Windows:** the `-setup.exe` installer, or the `.zip` to unpack and run. The app is not signed, so Windows may warn
     about it. Choose "More info" and then "Run anyway" if you trust it.
   - **Linux:** the `.AppImage`. Make it executable, then start it.
3. At the first start, choose which Claude account to use:
   - **Separate folder:** a login only for Questglot, kept with its data. Your usual Claude Code login is not touched, and
     it can be another account.
   - **Another folder:** one you already use for a Claude Code login, or a new one.
   - **This computer's own account:** the login that Claude Code normally uses.
4. Create a game, press **Window…** and choose the game's window. Then press **Capture**.

Every translation uses the limits of your Claude account. The bottom of the window shows the last known usage.

### What is sent to Claude

Each capture sends the cropped picture of the window, the last few lines of the story and the known facts about the game.
If you choose a whole screen instead of a window, everything on that screen is in the picture. Captures and translations
are stored on your computer only.

### Which windows can be captured

Windowed and borderless games work on both systems. On Windows, a game in exclusive fullscreen is not in the list; choose its
screen instead, or switch the game to borderless.

On Windows, the title bar, menu bar and borders are cut off by themselves. On Linux, cut them off once under **Settings → Game →
Crop**, because the desktop does not tell apps where they are.

## Shortcuts

There are none until you set them under **Settings → Questglot → Shortcuts**. While you have them in
view, pressing one only makes it light up, so you can test it.

- **KDE Plasma on Wayland** asks once, at the first start, whether Questglot may have its four shortcuts. Accept it, with or
  without keys. You can change the keys in Questglot or in KDE's System Settings.
  Keys with Shift are shown as the character they type, such as `Ctrl+*`.
- **Other Wayland desktops** may not support shortcuts for apps. Use URLs there.
- On KDE the app adds itself to the application menu, because KDE accepts shortcuts only from apps listed there. To remove
  it, delete `io.github.kopert.questglot.desktop` from `~/.local/share/applications`.

## Stream Deck and other tools

Switch on **Settings → Questglot → URLs** and copy the URL for an action. In the Stream Deck app, add a **Website** action, paste the
URL and tick the option to open it in the background. Any tool that can open a URL works, such as
`curl http://127.0.0.1:4817/<secret>/capture`.

The URLs work only on the computer running Questglot, and contain a secret so that websites cannot trigger them. **Replace the secret** makes
the old ones stop working.

## Portable mode

Create a folder named `Questglot data` next to the `.AppImage` or `Questglot.exe`, and everything is stored in it: settings,
games, captures, and the separate Claude login if you choose that one. The whole folder can be moved to another place.

**A copy of that folder includes the Claude login.** Don't share it.

Updating or uninstalling an installed copy on Windows leaves that folder in place. Delete it yourself to remove the data.

Without that folder, data is kept in `%APPDATA%\Questglot` on Windows and `~/.config/Questglot` on Linux.

## Development

Needs Node.js 24 or newer.

```sh
npm ci
npm run dev      # build and start
npm run check    # types and lint
npm test         # unit tests
npm run e2e      # tests of the real window
```

No test uses a Claude account: they run against a stand-in. [Design](docs/design.md) explains what the app does and why,
and the [feasibility notes](docs/feasibility.md) what was tested on real desktops.

Licensed under the [MIT licence](LICENSE).
