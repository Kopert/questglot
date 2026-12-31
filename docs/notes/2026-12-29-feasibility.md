# Feasibility notes (2026-12-29)

Test results and decisions that led to the [design](../specs/2026-12-29-questglot-design.md).

## Claude Pro subscription
- Works through headless Claude Code (`claude -p`) with the normal Pro login; no API key.
- Anthropic's help page (dated 2026-10-30) says `claude -p` still draws from subscription limits.
  A plan to bill it separately was announced, then paused in June 2026, so it could change.
  https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan
- One process can stay open (`--input-format stream-json`) and take one image after another,
  which also keeps earlier screens as context.
- MCP is a poor fit: it lets Claude call tools, and here the app needs to call Claude.

## Measurements (synthetic clean-font screenshots, effort low, one short run per model)
| Model | New process per image, 1280x960 | Open process, 320x240 |
|---|---|---|
| Haiku 5.5 | 2.4-3.2 s | 1.2-1.7 s |
| Sonnet 5.6 | 2.6-3.2 s | 1.9-2.5 s |
| Opus 5.6 | 2.1-2.2 s | 2.2-3.1 s |

First column is Claude Code's own reported duration and may omit some startup time.
All Japanese was transcribed correctly. After a screen about a missing daughter, Sonnet and Opus
rendered a later ambiguous "aitsu" as "she" (they used "they" without context); Haiku chose "he".

API-equivalent cost Claude Code reported for a first-seen 1280x960 image:
Haiku $0.0006, Sonnet $0.010, Opus $0.021. Remembered history adds to this.

## Test on 15 real captures (Traditional Chinese DOS game, 1440x1080)
Each capture was an independent request in a Claude Code process started 4 s earlier. Effort low, one run each,
up to 9 in parallel. Output: source, English, pixel box, new facts, note. Median (range):

| Model | Few text items | Full button screen (16+ items) | Average API-equivalent cost, few / many |
|---|---|---|---|
| Haiku 5.5 | 3.3 s (1.7-5.6) | 7.7 s (7.0-10.6) | $0.0008 / $0.0014 |
| Sonnet 5.6 | 2.5 s (1.6-4.7) | 4.8 s (4.3-5.7) | $0.014 / $0.017 |
| Opus 5.6 | 3.7 s (2.7-5.0) | 5.5 s (5.5-6.2) | $0.028 / $0.035 |

- Sonnet and Opus read every side-button label correctly on all six button screens. Haiku misread one label on
  three screens and skipped the buttons on another.
- Boxes were checked by eye on two menu screens and were close to the text for all three models. Replacing the
  text is workable; boxes need a few pixels of padding.
- Half-drawn title screens gave wrong or tentative titles; Sonnet and Opus flagged the animation when it mattered most.
- Images influence the result, but also invite guesses (e.g. "her", or who is speaking).

## Local app and context
- The app starts `claude` as a child process and exchanges JSON lines over stdin/stdout. No network server needed.
- Sending `/clear` wiped the conversation in 0.23 s in one Haiku test; the next request could not recall the earlier
  code word. The Agent SDK docs describe `/clear` for streaming input; the `claude -p` page does not mention it.
  https://code.claude.com/docs/en/agent-sdk/slash-commands
- So the app can own context: known facts + recent lines + image in, translation + proposed facts out.
- Proposed facts need filtering: some were trivial or guesses (Haiku called 405 "gold"; it is probably HP).

## Separate account and usage limits (checked with Claude Code 2.1.358 on Linux)
- With `CLAUDE_CONFIG_DIR` set to an empty folder, `claude auth status` used that folder and reported not logged in,
  although the default account on the machine is logged in. It prints JSON and exits 1 when logged out.
- `claude auth login` is a dedicated login command. An actual login in a separate folder was not tested.
- Translation runs emit a `rate_limit_event` with `unifiedWindows.five_hour` and `.seven_day`: used fraction and reset
  time. No extra request needed, but these fields may change between Claude Code versions.
- Sending `/usage` in headless mode returns the same as readable text, with 0 tokens used.
- To consider: environment variables such as `ANTHROPIC_API_KEY` could override the chosen account, so the app should
  clear them for its Claude process and show which account is active.

## Capture and shortcuts on Plasma 6.8 Wayland (Electron 45.8.2 throwaway app)
- Choosing and capturing a window worked on the user's desktop. The stream started 0.08 s after the choice, so there
  was no second picker. The capture was 640x508; check whether that includes a title bar that needs cropping.
- Shortcuts first failed although `register()` and `isRegistered()` returned true. Causes, found by recording D-Bus:
  1. The portal rejects apps without an installed desktop entry ("An app id is required"). The app must create its
     entry before Electron contacts the portal; doing so at startup worked even on the first launch.
  2. Electron gives F-key shortcuts IDs with an empty key name, so several F-keys overwrite each other. Number,
     letter, Home, Insert and PageUp keys were fine.
  3. KDE shows a "Global Shortcuts Requested" window that must be accepted with OK. Electron's docs say it does not.
- With those handled, KDE passed all three shortcuts to the app in an isolated session. They were triggered through
  KDE's own service, not by physical keys.
- Confirmed by the user on the real desktop: shortcuts work with another window focused, and KDE does not ask again on
  later launches unless its entries are removed.
- Entries stay in KDE's shortcut settings after the app closes (harmless, but the user had to remove them by hand). The
  shortcut ID contains the key, so changing keys probably leaves old entries behind. The app should offer cleanup.
- On close, Electron logs a failed `Request.Close` call for an already finished request. Harmless.
- The real app must not trust `register()`: offer a "press your shortcut now" check. On Linux, refuse Ctrl+Alt+F1-F12
  (they switch consoles) and warn about F-keys. Launching with `--capture` works as a fallback.

- Shortcut cleanup: calling `cleanUp` on the app's component in `org.kde.kglobalaccel` while the app was closed removed
  all three leftover entries (isolated session).
- Electron's shortcuts stop working on KDE after every restart of the app. KDE turns them off when the app closes, and Electron
  does not bind them again, because KDE still lists them. The app therefore registers four named shortcuts itself. Checked in
  isolated Plasma 6.8 sessions with real key events:
  - KDE asks once for all four, and not again after restarts. Cancelling is remembered.
  - `setForeignShortcutKeys` of `org.kde.KGlobalAccel` changes a key without a window, but does not check whether another program
    has it. The app asks `globalShortcutsByKey` first.
  - KDE goes by the typed character: Ctrl+Shift+8 arrives only when registered as Ctrl+* (US layout).
  - F-keys arrive correctly this way. Num pad digits need Num Lock.
  - After a restart of either portal service, the app has to bind again.
- Always on top: Electron's `alwaysOnTop` does nothing on Wayland, though `isAlwaysOnTop()` returns true. A one-line KWin
  script loaded over D-Bus (`org.kde.kwin.Scripting`) that sets `keepAbove` worked, both on and off (isolated session).

## Slow and skipped captures on Plasma (2026-12-30, real app in an isolated session)
- Chromium encodes a canvas on the page only while the page is idle, and gives up waiting after a second. After a mouse click
  this took 1.0 to 1.35 s for a detailed 2300x1328 picture, without a click 0.3 s. So the app encodes in a worker.
- KDE's stream was current: a capture 50 ms after a change on screen always had the new picture.
- Presses of the shortcut all arrived. The ones that seemed lost gave exactly the same picture as before. A click on Capture
  usually gives another picture, because the game's title bar changes its colour when the game loses the focus.

## Windows test (2026-12-29, Electron 45.8.2 throwaway app, run by the user)
- Built on Linux with `electron-builder --win portable`; neither Wine nor a Windows runner was needed.
  The user unpacked the `.exe` and ran the files inside, as with a `.zip`. Running the self-unpacking `.exe` itself was not
  tested; the design no longer uses that format.
- **Windowed game:** the right window was captured, also while covered. The picture includes the title bar and borders
  (1442x1132), so cropping is needed.
- **Borderless fullscreen game:** listed and captured at 2560x1440.
- **Exclusive fullscreen game:** not in the window list. Capturing the whole monitor did work. Not established: whether it
  is missing only because it minimizes when the user switches away.
- The stream kept delivering frames while a game had the focus: the newest was 19 to 40 ms old at each capture. Closing
  a game ended the stream, and the app noticed.
- All three shortcuts (Ctrl+Alt+8/9/0) worked. The log shows capture with a game focused; previous and next were only
  logged with the test app focused.
- **Claude Code** (WinGet install, `claude.exe` found through PATH) worked as a background process with
  `CLAUDE_CONFIG_DIR` set to a folder containing spaces. `claude auth login`, opened by the app in its own console
  window, logged in to that folder. `claude auth status` then reported the login.
- Two small pictures with `/clear` between them came back translated in 3.2 s and 1.3 s (Sonnet, effort low).
- Only one `rate_limit_event` arrived for the two translations, so usage does not come with every reply. Its fields were
  as on Linux; `status` was `allowed_warning` above a threshold.
- Not tested: an npm install (`claude.cmd`). `cmd.exe` cannot carry a prompt with line breaks as an argument, so that
  case would need `--system-prompt-file`.

## Decided by the user
- Both views are wanted, switchable in the app: text beside the capture, and text drawn over it.
- Sonnet is the default model.
- Windows (`.exe`) and Linux (`.AppImage`; target setup: EndeavourOS, KDE Plasma, Wayland).
- Electron + TypeScript, as strict as possible, with all libraries up to date.
- Test-driven development. CI on GitHub, light on minutes.
- The repository will probably be public. Its README must state clearly, from the first version, that the app is
  developed by AI agents.
- Required: a setting for the Claude config directory (`CLAUDE_CONFIG_DIR`), and a way to open Claude Code there to log
  in. Reason: the computer's default Claude account may not be the one meant for this app.
- Wanted: show usage of the 5-hour and weekly limits.
- Keyboard shortcuts are optional, with no defaults.
- The app also listens to GET URLs for the same triggers (capture, previous, next), e.g. for a Stream Deck.
- The name is Questglot, app ID `io.github.kopert.questglot`.

## Not tested
- How many captures fit in a Pro usage window (shared with other Claude use).
- Japanese on real captures, vertical text; long-game quality with accumulated facts.
- Google Translate speed for comparison.
- Whether the 640x508 capture includes a title bar.

## Alternatives
Other models through an OpenAI-compatible endpoint were tried on 2026-12-30: [2026-12-30-endpoints-design.md](../specs/2026-12-30-endpoints-design.md).

- Claude API key: same models, pay per use, separate from the Pro limits.
- Gemini API: has a free tier; limits not confirmed from Google's own page.
- Local: https://github.com/bquenin/interpreter (offline OCR + translation, Linux). This machine has
  integrated AMD graphics and 14 GB RAM, so a good local vision model would likely be slow.
- RetroArch AI Service can post frames to a custom local URL, but covers RetroArch only.
  https://docs.libretro.com/guides/ai-service/
