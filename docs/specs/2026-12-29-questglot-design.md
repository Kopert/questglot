# Questglot: design

Status: approved by the user on 2026-12-29, with the View and account changes included below. Build plan: [2026-12-29-first-version.md](../plans/2026-12-29-first-version.md).
Evidence and measurements: [2026-12-29-feasibility.md](../notes/2026-12-29-feasibility.md).
Since version 0.2.0 an OpenAI-compatible endpoint can translate instead of Claude: [2026-12-30-endpoints-design.md](2026-12-30-endpoints-design.md), built after
[2026-12-30-endpoints.md](../plans/2026-12-30-endpoints.md). Where this document says Claude, it describes that way of translating; the queue, history, context and
window are the same for both.
Items marked **(proposed)** were filled in by the agent. Everything else came from the user or was agreed with them.

## Why
The old tool sends game captures to Google Translate Images through a browser script. It breaks when Google changes the
page, its pictures are often hard to read, and it knows nothing about the game. The new app uses the user's Claude
subscription, which reads the picture, remembers the story and gives better translations at a similar pace of play.

## Goals
- Capture a chosen game window at any moment, queue captures, and move back and forth through the translations.
- Always show the original and translated text under the capture, and optionally draw the translation over the picture.
- Keep names and story consistent across a long game while sending little context.
- Fit in a narrow window beside a 4:3 game.
- Run on Windows (`.exe`) and Linux (`.AppImage`; target: EndeavourOS, KDE Plasma, Wayland).
- Use a Claude account chosen for this app, separate from the computer's default one, or a model at an endpoint.

## Non-goals for the first version
Continuous or automatic translation, drawing on top of the game itself, audio, macOS, and access to the URLs from other
computers. Other translation services were one too, until endpoints were added in version 0.2.0.

## It has failed if
- It ever uses a Claude account the user did not choose for it.
- It uses up the Pro limits through large context or accidental triggers.
- A capture is lost because Claude was slow, unavailable or over its limit.
- It claims something works (a shortcut, always on top) when it does not.

## Approaches considered
| | Gains | Costs |
|---|---|---|
| **Electron + TypeScript (picked)** | Capture and shortcuts built in on both systems; both views are web pages; standard packaging | Large download, more memory |
| Python + Qt | Familiar from the old app | Separate capture and shortcut code per system; Linux capture libraries hard to bundle |
| Tauri (Rust) | Smallest app | Separate capture code; Wayland shortcuts unconfirmed; slower to develop |

The agent recommended Electron and the user accepted it. For Claude, a background Claude Code process was picked over
the paid API (separate cost) and MCP (it lets Claude call the app, not the reverse).

## The window
One vertical window, freely resizable. The capture takes the full width, so a wider window gives a bigger picture.

    +------------------------------+
    | [Game profile v]   [Window…] |
    | +--------------------------+ |
    | |                          | |
    | |         capture          | |
    | |                          | |
    | +--------------------------+ |
    | [<] [Capture] [>] [View]     |
    | 12 / 14 · 2 waiting          |
    |------------------------------|
    | 村長「娘のユキが…            |
    | Chief: "My daughter Yuki     |
    | went to the northern cave…"  |
    |------------------------------|
    | 5h 21% · week 43%   [ ] On top|
    | name@example.com    [Settings]|
    +------------------------------+

- **Four actions:** capture, previous, next, switch view. Each has a button, an optional shortcut and an optional URL.
- **View** switches the picture between the untouched capture and the one with translations drawn over the original
  text. The choice is remembered between runs.
- **Original text and translation are always shown** below the picture, in both cases. Notes and warnings appear there too.
- **Always on top:** checkbox, off by default.
- **Following (proposed):** if the newest capture is on screen, a new capture takes its place. If the user has gone back
  to an older one, the view stays there and only the counter changes.
- Clicking the usage area opens the account panel (see Account).
- Capture is off until there is a game and a window, and the window says which is missing. The capture in view can be deleted
  there, after a question.
- Known facts, history, shortcuts, URLs and cropping live in Settings, not in the main window **(proposed)**.
  Settings has two tabs, one for the open game and one for everything that all games share, so it is clear what a change affects.

## Capturing
- "Window…" opens the system picker on Linux. On Windows the app shows its own list, since there is no system picker to
  rely on **(proposed)**. The window is chosen once per launch.
- On Windows, monitors are listed below the windows as "Whole screen, for fullscreen games that aren't listed", because
  games in exclusive fullscreen do not appear as windows. Picking one shows a warning that everything on that screen,
  such as notifications, is captured and sent to Claude. The app never picks a monitor by itself.
- The app keeps the window's video stream open and saves a frame as PNG when triggered.
- On Windows the app asks the system where the content of the window begins, and cuts off title bar, menu bar and borders.
  More can be cut off by hand, per profile. On Linux the desktop does not say which window was picked, so cropping is by hand.
  Cropped captures are what Claude sees.
- A capture identical to the one before it is not translated again **(proposed)**, and the window says so.
- The picture is shown as soon as it is taken, before it is encoded and saved, which can take a second for large pictures.
- If the game window closes, the app says so and offers the picker.

## Queue and history
- Every capture is saved to disk before anything else happens. States: waiting, translating, done, failed.
- One capture is translated at a time, in order, so each can use the lines before it.
- **Redo** translates the capture on screen again, also when its translation was usable. The old one stays until a usable answer
  replaces it. A redone capture does not correct the one before it.
- A network or Claude error is retried once, then the capture is marked failed with a Retry button. Failed captures do
  not block later ones **(proposed)**.
- At a usage limit the queue pauses, shows the reset time, and continues after it or when the user presses Resume.
- After a restart, unfinished captures return to the queue, paused until the user presses Resume **(proposed)**.

## Game profiles
Each profile keeps its name, source language (or automatic), target language (default English), crop, known facts and
history. History stays on this computer; only the small context below is sent. Profiles and single captures can be deleted.

### Context: short by design
Each request contains the picture and at most:
- **Known facts:** 30 facts, 2,000 characters in total. One short sentence each: names and chosen spellings, who people
  are, relationships, places, terms.
- **Recent lines:** the last 8 captures with story text, 1,500 characters in total, original and translation. Menu
  labels are left out.

These limits are **(proposed)** starting values in one configuration file.

How facts stay short: Claude is told to add only facts that will still matter hours later, never what is merely visible,
never guesses, and to merge or shorten instead of piling up. It returns small changes (add, replace, remove) with each
translation, so there is no extra request. The app enforces the limits itself: if an addition does not fit, it is
dropped, and the next request asks Claude to condense. Facts the user wrote or edited are locked: Claude cannot change
them, and they are always sent. The settings page does not let locked facts exceed the limit.

## Claude
- The app starts the installed Claude Code in the background and exchanges JSON lines with it. It finds `claude`
  automatically, or the user gives its path. If it is missing, the app links to the install page.
- Options: no tools, no MCP servers, no user or project settings, no saved sessions, low effort, chosen model (default
  Haiku), and an empty working folder owned by the app, so no personal instructions leak in.
- `/clear` is sent before every request; the app alone decides the context. If clearing or the process fails, or a
  request takes over 60 seconds **(proposed)**, the process is restarted.
- The translator sits behind one interface: picture + context in, result out. The endpoint is the second one behind it.

### Result
- `kind`: narration, dialogue, menu, title or other
- `blocks`: original text, translation, speaker if visible, box in pixels
- `previousCorrection`: new translation for the previous capture, only when this one completes its sentence
- `factChanges`: add, replace or remove
- `note`: only for real uncertainty, such as half-drawn text

The app validates all of it and retries once if it is malformed. Boxes outside the picture are clipped; a block without a
usable box still appears in the text below the picture. A corrected translation is marked "updated". Claude's text is always shown as
plain text, never as HTML.

Pictures larger than Claude processes unscaled are resized by the app first, and boxes are scaled back.

### Drawing over the picture
Boxes get a few pixels of padding and a solid background. Text shrinks to fit down to a readable minimum, then the box
grows downward **(proposed)**.

### Account
- On first start the user must choose: a separate folder (suggested, inside the app's data folder), another folder, or
  the computer's default account. Nothing is sent to Claude before that choice.
- The folder is passed as `CLAUDE_CONFIG_DIR`. Environment variables that could switch the account or provider (such as
  `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`) are removed for this process only.
- **Account panel**, opened by clicking the usage area:
  - the configuration folder in use
  - the login in that folder, as reported by `claude auth status` (email and plan where available), or "not logged in"
  - "Change folder…", which also accepts a new, empty folder
  - "Open Claude Code", which opens a terminal window running Claude Code with that folder, so the user can log in there
  - "Check again", also done automatically when the app regains focus **(proposed)**
  - usage details and reset times
- Changing the folder pauses the queue and restarts the background process. Translation resumes once the new folder has
  a login. The first-start choice uses this same panel.
- If no known terminal program is found, the panel shows the command to copy **(proposed)**.
- The active account is always visible. If it changes unexpectedly, the queue pauses until the user confirms.

### Usage
The 5-hour and weekly percentages and reset times arrive with translations at no extra cost, but not with every one. The
app shows the last known figures with the time they arrived, and "unknown" until the first ones. A refresh button uses
`/usage`, which used no tokens. If a Claude Code update changes these messages, the app shows "unknown", never a guess.

## Triggers
### Shortcuts
Four, all optional, no defaults. The system's word that a shortcut works is not trusted: each press lights it up in the settings,
so the user can test it. While the shortcut settings are in front, that is all a press does.
On Linux it refuses Ctrl+Alt+F1 to F12, which switch consoles, and explains that other F-keys do not work reliably
on Wayland desktops other than KDE.

On KDE the app creates its desktop entry before contacting the system. There it registers its shortcuts itself, over
D-Bus and by name (Capture, Previous capture, Next capture, Switch view, Translate again), instead of through Electron: Electron does not bind
shortcuts again that KDE still lists, and KDE ignores those after a restart of the app. KDE asks once for all, and
once more after an update that adds one. KDE's own
list then counts, so a key changed in its settings is shown in the app too. Entries of older versions are removed.

### URLs
Off by default. When on, the app listens on `127.0.0.1` only:

    http://127.0.0.1:<port>/<secret>/capture   (also /previous, /next, /view)

The secret is random, can be regenerated, and stops websites from triggering captures. Settings has a copy button per URL.
Requests with a wrong secret or an unexpected Host header are refused. Replies are short JSON.

### Always on top
Electron's own setting on Windows. On KDE Wayland, a small KWin script that affects only this app's window. Elsewhere
on Wayland the checkbox is disabled with an explanation.

## Packages
- **Linux:** one `.AppImage`. **Windows:** one installer (`.exe`) and one `.zip` to unpack and run.
- Data is normally kept in the user's app data folder.
- **Portable mode**, on both systems: if a folder named `Questglot data` exists next to the program (the `.AppImage` or
  `.exe`), everything is stored there, including the app's own Claude folder and its login, and the key of an endpoint. There is no separate download.
  The app's own Claude folder is remembered by role, not by full path, so the whole folder can be moved. The README explains
  this and warns that a copy of the folder includes the login.

## Quality
- TypeScript in its strictest settings, current versions of all libraries, a lockfile, and grouped weekly update requests.
- Renderer isolated and sandboxed; no remote content.
- Test-driven. Most logic (queue, context limits, result validation, box scaling, URL checks) lives in plain modules
  without Electron. A stand-in for Claude speaks the same JSON messages, including errors, limits and bad output, so
  automated tests never use the subscription. A few end-to-end tests drive the real window.
- By hand before each release: the system picker, real key presses and login, on both systems.
- CI on GitHub: checks and tests on Linux for each push, cancelling outdated runs and skipping documentation-only
  changes. Windows tests and both packages only for releases or on demand.
- The README says at the top, from the first commit, that the app is developed by AI agents.
- The licence is MIT, confirmed by the user.

## Order of work
1. A small throwaway test on Windows: capture, shortcuts, Claude Code in the background. If it fails, this design changes.
2. The core without a window: queue, profiles, context, Claude.
3. The window with the View switch, then capture and triggers.
4. Account, usage and first-start setup.
5. Packaging, CI and README.

## Still open
- Whether Pro limits suffice for long sessions. The usage display will show it in practice.

## Left to the builder
UI framework, storage format, file layout, test tools, exact wording of the prompt, colours and spacing.
