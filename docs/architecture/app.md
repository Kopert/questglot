# App, window and storage

## Processes

`src/main/main.ts` connects everything: it opens the window, picks the data folder, and gives the `Controller` its parts as functions, so
that tests can replace each one. Only one instance runs; a second start brings the first window forward.

The window is sandboxed and isolated, opens no other pages, and is granted only screen capture and writing to the clipboard. It talks to the app
through the bridge in `src/shared/bridge.ts`. Commands are checked with Zod in `src/main/ipc.ts`, and only the app's own window is answered.

`backgroundThrottling` is off, because the video stream has to keep running while a game covers the window.

## State

The controller builds one `AppState` with everything the window shows, and sends it after every change; several changes at once are sent as one.
It carries the capture on screen and counts, not all captures, because a long game has thousands. The key of an endpoint is never part of it,
only whether one is saved.

`Navigation` (`src/core/navigation.ts`) follows new captures only while the newest one is on screen.

## The window

A picture on top, as wide as the window, then the actions, notices, the texts, and a line with the translator. Settings has two tabs: one for the
open game, one for the whole app. First start asks what should translate; nothing is sent before that choice.

- **View** switches between the plain capture and translations drawn over it. Original and translation are always listed below.
- **A new picture is shown at once,** before it is encoded and saved. `shot.ts` matches it to the saved capture by its hash.
- **Drawing over the picture** (`overlay-layout.ts`): each box gets 4 pixels of padding. Text starts near the size of the original and shrinks to
  12 pixels, also rather than breaking a word. If it still does not fit, the box grows downward. If that would cover another text, it uses
  free space at its side first. Without such space, texts can still overlap.
- Notices name one missing step at a time: translator, game, window.

## Storage

Plain files in the data folder, written by `src/core/store.ts`:

    settings.json
    endpoint-key.json                  the key of the endpoint, see translators.md
    claude/                            the app's own Claude login, if chosen
    empty/                             the working folder of Claude Code
    profiles/<id>/profile.json         one game: languages, crop, known facts
    profiles/<id>/captures/<id>.png    the picture, saved first
    profiles/<id>/captures/<id>.json   its state and translation

- Writes happen one after another. Each goes to a temporary file that is then renamed, so a power cut leaves the old or the new file, never half of one.
- IDs of captures begin with the time, never go back when the clock does, and sort in the order they were taken.
- A damaged capture is skipped and counted. A damaged file of settings or of a profile is copied to `<file>.damaged` first. Settings keep every value
  that is still valid, and the window says that some were reset. If the chosen account or translator is among the lost ones, the user is asked again,
  so nothing goes to an account or a service they did not choose. A damaged profile starts afresh as "Recovered profile", with its history.
- **A failed save stops nothing else.** Every save of settings, a game or the key goes through `Controller.#save`. The change is used, and the window
  says that it is not on the disk until a later save, or "Try again", works.
- **A failed deletion is undone in the window:** the capture or game is shown again, with a notice. `Failures.tsx` shows such notices in the main window
  and in Settings, which covers it.
- A deleted game stays deleted, even if an answer for it arrives later.
- New fields need a default, so that files of older versions keep loading.

## Data folder and portable mode

Normally `%APPDATA%\Questglot` or `~/.config/Questglot`. If a folder named `Questglot data` lies next to the `.AppImage` or `.exe`, that is used
instead (`src/main/data-folder.ts`). This is the only switch for portable mode; there is no separate download. The app's own Claude folder
is remembered by its role and not by its path, so the folder can be moved.
Electron creates the usual folder when it is asked for its path, so in portable mode it is not asked.
