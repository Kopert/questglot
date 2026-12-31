# Questglot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A desktop app that captures a game window, translates it through a chosen Claude account and shows the result beside or over the picture.

**Architecture:** Plain TypeScript modules hold the rules (context, queue, result checks) and know nothing about Electron. A translator drives one background Claude Code process over JSON lines. Electron's main process connects these to capture, triggers and a React window.

**Tech Stack:** Electron, TypeScript 7, React, Vite, Zod, Vitest, Playwright, oxlint with type-aware rules, electron-builder.

**Spec:** [2026-12-29-questglot-design.md](../specs/2026-12-29-questglot-design.md). Evidence and message formats: [2026-12-29-feasibility.md](../notes/2026-12-29-feasibility.md).

## Global Constraints

- Install every library at its latest version when Task 2 runs, and commit the lockfile. Checked together on 2026-12-29: TypeScript 7.1.2, Vite 8.4.6, Vitest 5.1.2, React 19.3.1, Zod 4.6.7, oxlint 1.100.0. Do not use typescript-eslint: it does not support TypeScript 7 yet.
- TypeScript: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noPropertyAccessFromIndexSignature`, `noUnusedLocals`, `noUnusedParameters`. No `any`, no non-null `!`.
- Test first. Automated tests never call the real Claude.
- `src/core` and `src/claude` never import Electron.
- App name, app ID and desktop entry name exist only in `src/shared/identity.ts` and `electron-builder.config.ts`, which imports it. Name `Questglot`, ID `io.github.kopert.questglot`.
- Context: at most 30 facts and 2,000 characters; at most 8 recent captures and 1,500 characters. Request timeout 60 seconds. Default model `sonnet`, effort `low`, target language English.
- Shortcuts have no defaults. URLs are off by default and listen on `127.0.0.1` only. "Always on top" is off by default.
- Claude's text is only ever rendered as plain text.
- README line 3, from the first commit: `**This application is developed by AI agents.**`

## Review Focus

1. Ten captures pressed within a second: all ten are saved and translated in order (Task 6).
2. A capture without any text: shown as "No text found", not as an error (Task 9).
3. Spaces and accents in folder paths, such as `C:\Users\José Silva`: Claude, login and the desktop entry still work (Tasks 5, 7, 12).
4. A second launch of the app: the existing window comes forward; there is never a second queue (Task 8).
5. A half-written file after a power cut: that capture is skipped and reported, the rest of the profile loads (Task 4).

## File Structure

    src/shared/    identity.ts  types.ts  limits.ts
    src/core/      context.ts  facts.ts  result.ts  image-size.ts  store.ts  queue.ts  navigation.ts
    src/claude/    prompt.ts  environment.ts  process.ts  translator.ts  account.ts  usage.ts
    src/main/      main.ts  ipc.ts  actions.ts  capture.ts  shortcuts.ts  url-server.ts
    src/main/platform/  kde.ts  terminal.ts  on-top.ts
    src/preload/   preload.ts
    src/renderer/  App.tsx  CaptureView.tsx  TextPanel.tsx  ActionBar.tsx  AccountPanel.tsx  Settings.tsx  stream.ts
    tests/fake-claude/fake-claude.mjs     tests/e2e/

Unit tests sit beside their module as `<name>.test.ts`.

---

### Task 1: Windows test (throwaway, decides whether the design holds)

**Files:** a folder outside the repository, starting from the Linux test app's source in `~/questglot-test-app` (see its README). Nothing from it is copied into the app.

- [x] **Step 1:** Extend the Linux test app: list windows from `desktopCapturer.getSources` with thumbnails, capture the chosen one, register Ctrl+Alt+8/9/0, and add a "Test Claude" button that finds `claude` (prefer `claude.exe`; a `claude.cmd` needs a shell), sends one bundled picture, then `/clear`, then a second one.
- [x] **Step 2:** Package with `npx electron-builder --win portable`. If building from Linux fails, ask the user before using a GitHub Windows runner.
- [x] **Step 3:** The user runs it on Windows with a windowed and a fullscreen game. Pass: the right window is captured, including while covered by another window; shortcuts work with the game focused; both pictures come back translated with `CLAUDE_CONFIG_DIR` set to a folder containing a space.
- [x] **Step 4:** Record the results in the feasibility notes. **If anything fails, stop and revise the design with the user.**

### Task 2: Project skeleton and shared types

**Files:** Modify `README.md`; Create `package.json`, `tsconfig.json`, `vite.config.ts`, `.oxlintrc.json`, `.gitignore`, `src/shared/identity.ts`, `src/shared/types.ts`, `src/shared/limits.ts`; Test `src/shared/limits.test.ts`

**Interfaces (Produces, `types.ts`):**

```ts
export type Action = "capture" | "previous" | "next" | "view";
export type Kind = "narration" | "dialogue" | "menu" | "title" | "other";
export interface Box { x1: number; y1: number; x2: number; y2: number }
export interface Block { source: string; translation: string; speaker: string | null; box: Box | null }
export interface Fact { id: string; text: string; locked: boolean }
export type FactChange = { op: "add"; text: string } | { op: "replace"; id: string; text: string } | { op: "remove"; id: string };
export interface TranslationResult { kind: Kind; blocks: Block[]; previousCorrection: string | null; factChanges: FactChange[]; note: string | null }
export type Failure = { kind: "limit"; resetsAt: number | null } | { kind: "auth" } | { kind: "malformed" } | { kind: "timeout" } | { kind: "process"; message: string };
export interface Capture { id: string; takenAt: number; width: number; height: number; hash: string;
  state: "waiting" | "translating" | "done" | "failed"; result: TranslationResult | null; failure: Failure | null; updated: boolean }
export interface Crop { top: number; right: number; bottom: number; left: number }
export interface Profile { id: string; name: string; sourceLanguage: string | null; targetLanguage: string; crop: Crop; facts: Fact[]; condenseFacts: boolean }
export interface UsageWindow { usedFraction: number; resetsAt: number }
export interface Usage { fiveHour: UsageWindow | null; week: UsageWindow | null; receivedAt: number }   // milliseconds
```

- [ ] **Step 1:** Create the configuration with scripts `check` (`tsc -p . && oxlint --type-aware .`), `test` (`vitest run`), `dev`, `build`, `dist:linux`, `dist:win`, `e2e`. Enable `typescript/no-floating-promises`, `typescript/no-explicit-any` and `typescript/no-non-null-assertion`.
- [ ] **Step 2:** Test that `LIMITS` equals `{ facts: 30, factCharacters: 2000, recentCaptures: 8, recentCharacters: 1500, requestTimeoutMs: 60000 }`; see it fail; add `limits.ts`; see it pass.
- [ ] **Step 3:** Extend the existing README, keeping line 3 as fixed above: what the app does, that it needs Claude Code installed and logged in, and that it is not made by Anthropic.
- [ ] **Step 4:** Run `npm run check && npm test`; expect success. Commit `chore: project skeleton`.

### Task 3: Facts, context and result checks

**Files:** Create `src/core/facts.ts`, `context.ts`, `result.ts`, `image-size.ts` and their tests

**Produces:**

```ts
applyFactChanges(facts: readonly Fact[], changes: readonly FactChange[], newId: () => string): { facts: Fact[]; dropped: number }
canLock(facts: readonly Fact[]): boolean            // locked facts alone stay within both limits
interface ContextPayload { targetLanguage: string; sourceLanguage: string | null; facts: Fact[]; recent: { source: string; translation: string }[]; condenseFacts: boolean }
buildContext(profile: Profile, history: readonly Capture[]): ContextPayload   // recent is oldest first
parseResult(raw: string, sent: { width: number; height: number }, original: { width: number; height: number }): TranslationResult | null
fitForClaude(width: number, height: number): { width: number; height: number }
```

- [ ] **Step 1: Facts tests.** Adding a 31st fact is dropped (`dropped === 1`); adding past 2,000 characters is dropped; `replace` and `remove` leave a locked fact unchanged; a `replace` that would exceed the limit is dropped; an unknown id is ignored; blank text is ignored.
- [ ] **Step 2: Context tests.** Ten finished narration captures give the last 8, oldest first; `menu` and `title` captures are left out; when text exceeds 1,500 characters the oldest go first; waiting and failed captures are ignored; `condenseFacts` is copied from the profile.
- [ ] **Step 3: Result tests.**

```ts
const size = { width: 1440, height: 1080 };
const raw = (box: number[]) => JSON.stringify({ kind: "menu", blocks: [{ source: "新遊戲開始", translation: "New Game", speaker: null, box }], previousCorrection: null, factChanges: [], note: null });
expect(parseResult(raw([-5, 10, 2000, 60]), size, size)?.blocks[0]?.box).toEqual({ x1: 0, y1: 10, x2: 1440, y2: 60 });
expect(parseResult(raw([50, 50, 40, 60]), size, size)?.blocks[0]?.box).toBeNull();   // unusable box, text kept
expect(parseResult(raw([10, 10, 20, 20]), { width: 720, height: 540 }, size)?.blocks[0]?.box).toEqual({ x1: 20, y1: 20, x2: 40, y2: 40 });
expect(parseResult("Sorry, I can't", size, size)).toBeNull();
expect(parseResult("```json\n" + raw([1, 1, 9, 9]) + "\n```", size, size)).not.toBeNull();
```

- [ ] **Step 4: Size tests.** `1440x1080`, `1920x1080` and `2560x1440` stay as they are; `3840x2160` becomes `2576x1449`; `2160x3840` becomes `1449x2576`.
- [ ] **Step 5:** See all fail, then implement. `fitForClaude`: a size fits when both sides, rounded up to multiples of 28, are at most 2576 and `ceil(w/28) * ceil(h/28) <= 4784`. If it does not fit, binary-search the largest long side that does, with the short side as `max(round(long / aspect), 1)`.
- [ ] **Step 6:** Tests pass. Commit `feat: context, facts and result rules`.

### Task 4: Storage

**Files:** Create `src/core/store.ts`; Test `src/core/store.test.ts` (real temporary folders)

**Produces:**

```ts
interface Settings { configDir: { mode: "unset" } | { mode: "default" } | { mode: "own" } | { mode: "folder"; path: string }; confirmedAccount: string | null;
  claudePath: string | null; model: string; shortcuts: Record<Action, string | null>; urls: { enabled: boolean; port: number; secret: string };
  onTop: boolean; overlay: boolean; activeProfile: string | null }
class Store { constructor(root: string);
  loadSettings(): Promise<Settings>; saveSettings(s: Settings): Promise<void>;
  listProfiles(): Promise<Profile[]>; saveProfile(p: Profile): Promise<void>; deleteProfile(id: string): Promise<void>;
  loadCaptures(profileId: string): Promise<{ captures: Capture[]; damaged: string[] }>;
  addCapture(profileId: string, c: Capture, png: Uint8Array): Promise<void>; saveCapture(profileId: string, c: Capture): Promise<void>;
  readImage(profileId: string, captureId: string): Promise<Uint8Array>; deleteCapture(profileId: string, captureId: string): Promise<void> }
```

Layout: `settings.json`, `profiles/<id>/profile.json`, `profiles/<id>/captures/<captureId>.json` and `.png`. Capture IDs sort by time. `own` is the suggested folder, `claude` inside the data folder; its path is never stored, so a portable copy can be moved.

- [ ] **Step 1: Tests.** Fresh settings have `configDir.mode === "unset"`, model `sonnet`, all shortcuts `null`, URLs disabled with port 4817 and a secret of at least 32 characters, `onTop` false; everything survives a reload; a capture saved as `translating` loads as `waiting`; a truncated capture JSON appears in `damaged`, stays on disk, and the others load; IDs containing `..` or a slash are rejected; the picture exists on disk before its JSON does.
- [ ] **Step 2:** See them fail. Implement with Zod schemas and writes to a temporary file followed by a rename.
- [ ] **Step 3:** Tests pass. Commit `feat: storage`.

### Task 5: Claude process and translator

**Files:** Create `src/claude/prompt.ts`, `environment.ts`, `process.ts`, `translator.ts`, `usage.ts`, `tests/fake-claude/fake-claude.mjs` and tests

**Consumes:** `ContextPayload`, `parseResult`, `LIMITS`

**Produces:**

```ts
claudeEnvironment(base: NodeJS.ProcessEnv, configDir: string | null): NodeJS.ProcessEnv
claudeArguments(model: string, systemPrompt: string): string[]
usageFromEvent(event: unknown, receivedAt: number): Usage | null
interface TranslationRequest { png: Uint8Array; width: number; height: number; original: { width: number; height: number }; context: ContextPayload }
type Outcome = { ok: true; result: TranslationResult } | { ok: false; failure: Failure }
interface Translator { translate(r: TranslationRequest): Promise<Outcome>; onUsage(f: (u: Usage) => void): void; refreshUsage(): Promise<Usage | null>; stop(): Promise<void> }
class ClaudeTranslator implements Translator { constructor(o: { claudePath: string; configDir: string | null; model: string; workDir: string; baseEnv: NodeJS.ProcessEnv }) }
```

Arguments: `-p --model <model> --effort low --tools "" --strict-mcp-config --setting-sources "" --no-session-persistence --system-prompt <prompt> --input-format stream-json --output-format stream-json --verbose`.

Messages: send `{"type":"user","message":{"role":"user","content":[…]}}` per line, with the picture as a base64 `image` block followed by a `text` block holding the context as JSON. A reply ends with a `type: "result"` line whose `result` is the text. `/clear` sent as plain string content also ends with a `result` line. Usage arrives as `rate_limit_event` with `rate_limit_info.unifiedWindows.five_hour` and `.seven_day`, each with `utilization` (0 to 1) and `resetsAt` (seconds).

- [ ] **Step 1:** Write `fake-claude.mjs`: same messages, behaviour chosen by the `FAKE_CLAUDE` variable (`ok`, `malformed`, `limit`, `auth`, `hang`, `crash`), and every received line plus its environment variable names appended to the file in `FAKE_CLAUDE_LOG`.
- [ ] **Step 2: Environment tests.** `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL`, `CLAUDE_CODE_OAUTH_TOKEN`, `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX` and an inherited `CLAUDE_CONFIG_DIR` are removed; the chosen folder is set exactly, including `/tmp/José Silva/claude`; with `null` no `CLAUDE_CONFIG_DIR` is present; the input object is not changed.
- [ ] **Step 3: Translator tests** against the fake. Two translations use one process and the log shows `/clear` before each; `malformed` gives `{ kind: "malformed" }`; `limit` gives `{ kind: "limit", resetsAt }`; `auth` gives `{ kind: "auth" }`; `hang` with a 200 ms test timeout gives `{ kind: "timeout" }` and the next request gets a new process; `crash` gives `process` and the next request works; usage `0.21` and `0.43` reaches `onUsage`; an unknown usage shape gives `null` without throwing; a translation without a usage event leaves the last usage as it was; `stop()` leaves no process.
- [ ] **Step 4:** See them fail, then implement. Treat a `rate_limit_info.status` that does not start with `allowed`, together with an error result, as a limit. That rejected form has not been observed yet: keep the raw message in the log when it first occurs.
- [ ] **Step 5: Prompt.** `buildSystemPrompt(): string` must say: return only the JSON of `TranslationResult` with `box` as `[x1,y1,x2,y2]` in absolute pixels; one block per separately placed text including buttons; ignore decorative background text and key labels such as F1; use the picture for speaker, setting and menus but never guess a speaker or gender without support; use `previousCorrection` only when this capture completes the previous sentence; add a fact only if it will matter hours later, one short sentence, never visible trivia or guesses, preferring replace over add; when `condenseFacts` is true, merge and shorten unlocked facts; `note` only for real uncertainty such as half-drawn text. Test that the fact limits in the text come from `LIMITS`.
- [ ] **Step 6:** Tests pass. Commit `feat: Claude translator`.
- [ ] **Step 7:** Add `npm run try-claude -- <picture>`, which runs one real translation and prints it. Never used in tests or CI.

### Task 6: Queue and navigation

**Files:** Create `src/core/queue.ts`, `navigation.ts` and tests

**Consumes:** `Store`, `Translator`, `buildContext`, `applyFactChanges`, `fitForClaude`

**Produces:**

```ts
type QueueStatus = { state: "running" | "idle" } | { state: "paused"; reason: "limit" | "auth" | "account" | "restart" | "user"; resumesAt: number | null }
type Resize = (png: Uint8Array, to: { width: number; height: number }) => Promise<Uint8Array>;   // Electron's nativeImage, supplied by Task 8
class Queue { constructor(o: { store: Store; translator: Translator; resize: Resize; now: () => number });
  open(profile: Profile): Promise<void>; add(png: Uint8Array, size: { width: number; height: number }): Promise<Capture>;
  retry(captureId: string): Promise<void>; pause(reason: "account" | "user"): void; resume(): void;
  readonly captures: readonly Capture[]; readonly status: QueueStatus; onChange(f: () => void): void }
class Navigation { index: number; readonly followsNewest: boolean; added(count: number): void; previous(): void; next(count: number): void }
```

- [ ] **Step 1: Queue tests** with a fake translator. Ten `add` calls without waiting are all stored and translated in order, one at a time; the picture is on disk before translation starts; a 3840x2160 capture is stored whole but sent at 2576x1449, and a 1440x1080 one is not resized; the second request's context contains the first translation; a first `process`, `timeout` or `malformed` failure is retried once, a second marks the capture `failed` and the next one still runs; `limit` puts the capture back to `waiting`, pauses with `resumesAt`, and continues after that time; `auth` pauses; reopening with unfinished captures pauses with `restart`; an identical picture directly after the previous one adds nothing and returns the existing capture; a failed capture's identical picture is translated again; `previousCorrection` changes the previous capture and sets `updated`; dropped facts set `condenseFacts`, and a later answer without drops clears it.
- [ ] **Step 2: Navigation tests.** Follows when on the newest; stays when on an older one; stops at both ends.
- [ ] **Step 3:** See them fail, implement (SHA-256 of the pixels sent as PNG for the repeat check), pass. Commit `feat: queue and navigation`.

`previousCorrection` replaces the whole translation when the previous capture has one block; otherwise it is ignored.

### Task 7: Account

**Files:** Create `src/claude/account.ts`, `src/main/platform/terminal.ts` and tests

**Produces:**

```ts
type AccountStatus = { state: "ready"; email: string | null; plan: string | null } | { state: "loggedOut" } | { state: "noClaude" } | { state: "unknown" }
readAccount(claudePath: string, configDir: string | null, baseEnv: NodeJS.ProcessEnv): Promise<AccountStatus>
findClaude(override: string | null, env: NodeJS.ProcessEnv, platform: NodeJS.Platform): Promise<string | null>
terminalCommand(o: { platform: NodeJS.Platform; available: readonly string[]; claudePath: string; configDir: string | null }): { file: string; args: string[]; env: Record<string, string> } | null
```

- [ ] **Step 1: Tests.** `claude auth status` JSON with `loggedIn: true` gives `email` and `subscriptionType`; `loggedIn: false` with exit code 1 gives `loggedOut`; missing fields give `null`, not an error; non-JSON gives `unknown`; terminals are tried in the order `konsole`, `xdg-terminal-exec`, `gnome-terminal`, `kitty`, `alacritty`, `xterm`; Linux passes the folder through `env CLAUDE_CONFIG_DIR=…` as one argument, so `/home/José Silva/claude dir` arrives whole; Windows opens `cmd.exe` with the variable in its environment (the quoting that worked in the Windows test: `/d /s /c "start "title" cmd.exe /k ""<claude>" auth login""`, passed verbatim); no terminal gives `null`.
- [ ] **Step 2:** See them fail, implement with argument arrays and never a joined shell string, pass. Commit `feat: account and login`.

### Task 8: Window, capture and the four actions

**Files:** Create `src/main/main.ts`, `ipc.ts`, `actions.ts`, `capture.ts`, `src/preload/preload.ts`, `src/renderer/stream.ts`, a bare `App.tsx`; Test `src/main/actions.test.ts`, `tests/e2e/capture.spec.ts`

**Produces:**

```ts
type ActionReply = { ok: true } | { ok: false; reason: "no-window" | "no-profile" | "no-account" }
class Actions { run(action: Action): Promise<ActionReply> }   // the only entry point for buttons, shortcuts and URLs
interface AppState { profile: Profile | null; captures: Capture[]; index: number; overlay: boolean; queue: QueueStatus; account: AccountStatus; usage: Usage | null; streaming: boolean; onTop: boolean; damaged: number }
```

- [ ] **Step 1: Tests.** Capture without a window, profile or chosen account gives the matching reason and stores nothing; `view` flips and saves `overlay`; crop is applied before saving.
- [ ] **Step 2: E2E tests** with the fake Claude, and the app's own window as capture source when `APP_TEST=1` in unpackaged builds: pressing Capture shows the fake translation; a second launch brings the first window forward and exits; switching View, closing and reopening the app keeps the chosen view.
- [ ] **Step 3:** Implement. A `Questglot data` folder next to the program (`APPIMAGE` on Linux, the `.exe` on Windows) holds all data, including Electron's own, when it exists (tested as a plain function); otherwise Electron's `userData` folder does. Isolation, sandbox and a strict content policy on; background throttling off; Linux uses the system picker once per choice; Windows shows its own list with thumbnails, windows first, then monitors under "Whole screen, for fullscreen games that aren't listed", where picking a monitor warns that everything on that screen is sent to Claude; when the stream ends the app says so and offers the picker. IPC input is checked with Zod.
- [ ] **Step 4:** Tests pass. Commit `feat: capture and actions`.

### Task 9: The main window

**Files:** Create `CaptureView.tsx`, `TextPanel.tsx`, `ActionBar.tsx`, `src/renderer/overlay-layout.ts`; Modify `App.tsx`; Test `overlay-layout.test.ts`, `tests/e2e/window.spec.ts`

**Produces:** `layoutOverlay(blocks: readonly Block[], picture: { width: number; height: number }, measure: (text: string, fontPx: number, widthPx: number) => number): { block: Block; box: Box; fontPx: number }[]`

- [ ] **Step 1: Layout tests.** Boxes grow by 4 px on each side and stay inside the picture; text shrinks to fit down to 12 px and then the box grows downward; blocks without a box are left out.
- [ ] **Step 2: E2E tests** at 420 px width. Picture on top at full width, then the four buttons, `12 / 14 · 2 waiting`, text, usage row, with no sideways scrolling; View changes only the picture and the text panel stays; hovering an overlay shows the original; an empty result shows "No text found"; a corrected capture shows "updated"; a failed one shows its reason and Retry; `<b>x</b>` from the fake appears literally.
- [ ] **Step 3:** Implement, pass, and send the user screenshots at 420 px and 800 px. Commit `feat: main window`.

### Task 10: Account panel, first start and usage

**Files:** Create `AccountPanel.tsx`; Modify `App.tsx`, `ipc.ts`; Test `tests/e2e/account.spec.ts`

- [ ] **Step 1: E2E tests.** On first start the panel opens and nothing is sent to Claude until a folder is chosen (the fake's log stays empty); choices are the suggested separate folder, another folder, or the computer's default account; clicking the usage row opens the panel with folder, email, plan, usage and reset times; "Change folder…" accepts an empty new folder and shows "Not logged in"; "Open Claude Code" runs the command from `terminalCommand`, or shows it to copy when there is none; regaining focus checks again and resumes after a login; a different email than `confirmedAccount` pauses the queue and asks; usage shows the time it arrived, and "unknown" before the first figures.
- [ ] **Step 2:** See them fail, implement, pass. Commit `feat: account panel and usage`.

### Task 11: URLs

**Files:** Create `src/main/url-server.ts`; Test `url-server.test.ts`

**Produces:** `class UrlServer { start(port: number, secret: string): Promise<void>; stop(): Promise<void> }`, constructed with `run: (a: Action) => Promise<ActionReply>`

- [ ] **Step 1: Tests** with real requests. `GET /<secret>/capture`, `/previous`, `/next` and `/view` run the action and reply `{"ok":true}`; a failed action replies 409 with its reason; a wrong secret or path replies 404 and runs nothing; other methods reply 405; a Host other than `127.0.0.1:<port>` or `localhost:<port>` replies 403; the address is `127.0.0.1`; a port already in use rejects with a clear message.
- [ ] **Step 2:** See them fail, implement with `node:http` and a constant-time secret comparison, pass. Commit `feat: URL triggers`.

### Task 12: Shortcuts, KDE and always on top

**Files:** Create `src/main/shortcuts.ts`, `src/main/platform/kde.ts`, `on-top.ts` and tests

**Produces:**

```ts
checkAccelerator(accelerator: string, platform: NodeJS.Platform, wayland: boolean): { ok: true; warning: "function-key" | null } | { ok: false; reason: "console-switch" | "duplicate" | "invalid" }
type ShortcutState = "unset" | "waiting" | "working" | "failed"
desktopEntry(executable: string): string
keepAboveScript(pid: number, title: string, on: boolean): string
setOnTop(window: BrowserWindow, on: boolean): Promise<"applied" | "unsupported">
```

- [ ] **Step 1: Tests.** `Control+Alt+F9` is refused on Linux and allowed on Windows; `Control+Shift+F9` warns on Wayland; a shortcut is `working` only after it was pressed, whatever `register()` returned, and `failed` after 15 seconds; `desktopEntry` quotes `/home/José Silva/My "Apps"/app.AppImage` by the desktop entry rules; titles with quotes and newlines cannot break out of the KWin script.
- [ ] **Step 2:** Implement. On KDE, write the entry before Electron's ready event, using `APPIMAGE` as the executable. Talk to KDE with `gdbus` and argument arrays: `org.kde.kwin.Scripting.loadScript`, run, unload; and `org.kde.kglobalaccel.Component.cleanUp` for leftovers. After changing a key, run the cleanup once the old key is unregistered.
- [ ] **Step 3:** Tests pass. The user checks on Plasma: accept KDE's window, press each key with a game focused, toggle always on top, remove leftovers. Commit `feat: shortcuts and always on top`.

### Task 13: Settings and profiles

**Files:** Create `Settings.tsx`; Modify `App.tsx`, `ipc.ts`; Test `tests/e2e/settings.spec.ts`

- [ ] **Step 1: E2E tests.** Create, switch, rename and delete a profile, with deletion confirmed; switching keeps each history separate; set languages; adjust the crop with a live preview; add, edit and delete facts, where an edited fact becomes locked and one that breaks `canLock` is refused with the reason; delete one capture; choose the model and Claude path; set and clear a shortcut with its state shown; turn URLs on, copy each one and regenerate the secret, after which the old URL replies 404.
- [ ] **Step 2:** See them fail, implement, pass. Commit `feat: settings and profiles`.

### Task 14: Packages, CI and release check

**Files:** Create `electron-builder.config.ts`, `.github/workflows/check.yml`, `.github/workflows/release.yml`, `.github/dependabot.yml`; Modify `README.md`

- [ ] **Step 1:** `check.yml`: Ubuntu only, on push and pull request, ignoring `**.md` and `docs/**`, cancelling outdated runs, with a dependency cache, `npm run check`, `npm test` and `xvfb-run npm run e2e`.
- [ ] **Step 2:** `release.yml`: on `v*` tags or by hand; tests and builds on both systems: an installer (`nsis`) and a `.zip` on Windows, the `.AppImage` on Linux; attaches all three to a draft release. Dependabot: weekly, one grouped request.
- [ ] **Step 3:** Extend the README with setup, the separate account folder, KDE's permission window, Stream Deck URLs, portable mode and that its folder contains the Claude login, and that Windows may warn because the app is unsigned.
- [ ] **Step 4:** With the user, on both systems: install, log in to a fresh folder, translate 20 real captures, restart, continue, and note how far the usage moved.
- [ ] **Step 5:** Commit `ci: checks and packages`. Publishing the draft release waits for the user.
