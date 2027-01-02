# Questglot

**This application is developed by AI agents.**

Questglot captures a game window, translates the text in it with an AI model, and shows the translation beside the game or
drawn over the picture. It is meant for playing games in languages you don't read, on Windows and Linux.

- Capture the chosen game window with a button, a keyboard shortcut or a local URL, such as from a Stream Deck.
- Translate a capture again when the result is not good, also with another model.
- Read the original text and its translation below the picture, or see the translation drawn over the picture.
- Names and story are remembered for each game, while the model is sent only a short summary.
- Translate with your Claude account, or with any model that can read pictures: at a service, or on your own computer.

Questglot is not made or endorsed by Anthropic.

## Setup

1. Get Questglot from the [releases](https://github.com/Kopert/questglot/releases):
   - **Windows:** the `-setup.exe` installer, or the `.zip` to unpack and run. The app is not signed, so Windows may warn
     about it. Choose "More info" and then "Run anyway" if you trust it.
   - **Linux:** the `.AppImage`. Make it executable, then start it.
2. At the first start, choose what should translate. Both ways are described below, and you can switch at any time under
   **Settings → Questglot → Translator**.
3. Create a game, press **Window…** and choose the game's window. Then press **Capture**.

### Translating with Claude

Install [Claude Code](https://claude.com/claude-code). You need a Claude account that can use it. On Windows, use its
normal installer or a current version from npm. Then choose which account Questglot uses:

- **Separate folder:** a login only for Questglot, kept with its data. Your usual Claude Code login is not touched, and
  it can be another account.
- **Another folder:** one you already use for a Claude Code login, or a new one.
- **This computer's own account:** the login that Claude Code normally uses.

Every translation uses the limits of that account. The bottom of the window shows the last known usage.

### Translating with an endpoint

An endpoint is an address through which programs talk to a model. Questglot works with those that are OpenAI-compatible, which many
services and local programs offer. No Claude account is needed.

1. Enter the **address**, such as `https://example.com/v1`. Programs on your computer usually have one of these:
   Ollama `http://localhost:11434/v1`, LM Studio `http://localhost:1234/v1`.
   With Ollama, also raise the context length to 16384 in its settings, or start it with `OLLAMA_CONTEXT_LENGTH=16384`. On graphics cards with
   less than 24 GB it is 4096 otherwise, which can be too little for a picture and a long answer.
2. Enter your **key** for the service. Local programs usually need none.
3. Choose a **model** that can read pictures. Models tested with Questglot come first, and
   [this guide](docs/model-testing.md) explains the test. **Test this model** sends one drawn picture and shows how much of it was read.

Prices and limits are those of the service. Questglot does not show them.

The key is stored encrypted, with the key store of Windows or of your Linux desktop. Where there is none, and in portable mode, it is stored
as plain text in the data folder, and Settings says so. It is sent only to the address it was entered for: when you enter an address on
another server, the key is removed.

### What is sent

Each capture sends the cropped picture of the window, the last few lines of the story and the known facts about the game to the translator you chose:
to Anthropic through Claude Code, or to the address of your endpoint. What happens to them there is up to that service.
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

- **KDE Plasma on Wayland** asks once, at the first start, whether Questglot may have its shortcuts, and again after an update that
  brings a new one. Accept it, with or
  without keys. You can change the keys in Questglot or in KDE's System Settings.
  Keys with Shift are shown as the character they type, such as `Ctrl+*`.
- **Other Wayland desktops** may not support shortcuts for apps. Use URLs there.
- On KDE the app adds itself to the application menu, because KDE accepts shortcuts only from apps listed there.
  See [Moving, updating and removing the AppImage](#moving-updating-and-removing-the-appimage).

## Moving, updating and removing the AppImage

On KDE Plasma, Questglot adds itself to the application menu at every start, with its icon. There is no need to create an entry.

- **Moving or renaming it:** start the AppImage once from its new place, and the menu entry points there. Version 0.2.1 and older also need
  the command `kbuildsycoca6` afterwards, or KDE keeps looking in the old place.
- **Updating:** close Questglot and replace the file. Make the new one executable. With the same name in the same folder, the menu entry
  keeps working. With another name, start it once as above.
- **Removing it:** delete the AppImage, and then what it leaves behind:
  - the menu entry and its icon:
    `~/.local/share/applications/io.github.kopert.questglot.desktop` and
    `~/.local/share/icons/hicolor/512x512/apps/io.github.kopert.questglot.png`
  - its shortcuts, if KDE's System Settings still list Questglot under Shortcuts
  - `~/.config/Questglot`, with your games, captures and settings. Keep it if you may come back.

## Stream Deck and other tools

Switch on **Settings → Questglot → URLs** and copy the URL for an action. In the Stream Deck app, add a **Website** action, paste the
URL and tick the option to open it in the background. Any tool that can open a URL works, such as
`curl http://127.0.0.1:4817/<secret>/capture`.

The URLs work only on the computer running Questglot, and contain a secret so that websites cannot trigger them. **Replace the secret** makes
the old ones stop working.

## Portable mode

Create a folder named `Questglot data` next to the `.AppImage` or `Questglot.exe`, and everything is stored in it: settings,
games, captures, the key of an endpoint, and the separate Claude login if you choose that one. The whole folder can be moved to another place.

**A copy of that folder includes the Claude login and the key.** Don't share it.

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

No test uses a Claude account or a real endpoint: they run against stand-ins. [DEVELOPMENT.md](DEVELOPMENT.md) covers testing on real
desktops and releases, [Architecture](docs/architecture/README.md) how the app works, and the [roadmap](docs/roadmap.md) what may come next.
Agents start with [AGENTS.md](AGENTS.md).

Licensed under the [MIT licence](LICENSE).
