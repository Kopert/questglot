# Endpoint Translator Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Questglot can translate through any OpenAI-compatible endpoint with vision, chosen for the whole app, with honest help in picking a model.

**Architecture:** The `Translator` interface and prompt move to `src/core`. A second translator in `src/endpoint` sends one web request per picture. The controller connects whichever translator is chosen; queue, facts, history and views stay as they are. A script in `tools/model-test` produces the test results that the app shows.

**Tech Stack:** as in the project (TypeScript, Electron, React, Zod, Vitest, Playwright). No new dependencies; Node's `fetch`.

**Spec:** [2026-12-30-endpoints-design.md](../specs/2026-12-30-endpoints-design.md). Base design: [2026-12-29-questglot-design.md](../specs/2026-12-29-questglot-design.md).

## Global Constraints
- Work on branch `openai-endpoint`. Commit each task and push it. Commits in UTC.
- Automated tests never use a real endpoint, key or Claude account. Ask the user before every run against a real one.
- The repository is public: no keys, personal details, usage figures of the user, or pictures of commercial games.
- `src/core`, `src/endpoint` and `src/claude` never import Electron. No `any`, no `!`, no unsafe assertions.
- Existing installations keep Claude Code and are asked nothing. The prompt sent to Claude stays byte for byte the same.
- The key never reaches the window, a log, an error message, the test output or a redirect.
- App: one request at a time, 180 s per request. Script: at most 4 at once, one per model, 1 s between starts.
- Each task: failing test first, then the code, then `npm run check && npm test`. Tasks 4, 5 and 7 also `npm run e2e`.

## Review Focus
1. A local program that is not running: the capture fails with "could not reach HOST", Retry works, later captures are not blocked. (Task 2)
2. An answer with status 200 that holds an error, or empty text because the model used everything up for thinking: a failure in words, never an
   empty translation. (Task 2)
3. A model that answers in pixels although asked for 0 to 1000: no box instead of a box at the edge; the text stays. (Task 1)
4. The address or translator is changed while a request is under way: the capture is translated once, by the new one, and the old key never
   reaches the new host. (Task 4)
5. A 403 for one picture, such as from a content filter: the server's words are shown and the user can resume or delete that capture. (Tasks 2 and 5)

---

### Task 1: Shared parts

**Files:**
- Create: `src/core/translator.ts` (`TranslationRequest`, `Outcome`, `Translator`, moved from `src/claude/translator.ts`)
- Move: `src/claude/prompt.ts` and its test to `src/core/`
- Modify: `src/core/result.ts`, `src/shared/types.ts`, `src/core/store.ts` (capture schema), `src/core/queue.ts`, imports
- Test: `src/core/prompt.test.ts`, `src/core/result.test.ts`, `src/core/queue.test.ts`

**Interfaces, produced:**
- `buildSystemPrompt(boxes: "pixels" | "relative"): string`
- `parseResult(raw, sent, original)` unchanged for Claude; `parseRelativeResult(raw: string, original: Size): TranslationResult | null`
- `Failure` gains `{ kind: "unavailable"; message: string }`, and an optional `message?: string` on `limit` and `auth`
- `QueueStatus` paused gains `message: string | null`

- [ ] **Step 1: Tests.**
  - The prompt for `"pixels"` equals a stored copy of today's text. `"relative"` differs only in the box sentence: "box is [left, top, right,
    bottom], each from 0 to 1000 relative to the width and height of the screenshot, tight around the original text."
  - `parseRelativeResult` places `[500, 250, 1000, 500]` on 1280x960 at `{x1: 640, y1: 240, x2: 1280, y2: 480}`.
  - A box with any value above 1000 or below 0 becomes `null`; its text stays.
  - `<think>{"blocks": 1}</think>{…}` is read as the part after `</think>`, by both functions.
  - The queue does not retry `unavailable`, marks the capture failed and goes on with the next.
  - A pause by `limit` or `auth` carries the failure's message; other pauses have `null`.
- [ ] **Step 2: Run them; they fail.** `npx vitest run src/core`
- [ ] **Step 3: Implement.**
- [ ] **Step 4: `npm run check && npm test` pass, then commit** `refactor: shared parts for a second translator`

### Task 2: The endpoint translator

**Files:**
- Create: `src/endpoint/address.ts`, `src/endpoint/request.ts`, `src/endpoint/translator.ts`, `tests/support/fake-endpoint.ts`, and a test beside each source

**Interfaces, produced:**
- `readAddress(text: string): { address: string; origin: string; host: string; isOpen: boolean } | null`. `isOpen`: `http` to a host outside the local network
- `type Connection = { address: string; key: string | null }`
- `send(connection, path: string, options: { body?: unknown; signal: AbortSignal }): Promise<Answer>` with
  `Answer = { kind: "ok"; json: unknown } | { kind: "refused"; status: number; message: string; retryAfterMs: number | null } | { kind: "unreachable"; message: string }`
- `class EndpointTranslator implements Translator`, constructor `Connection & { model: string; now: () => number; timeoutMs?: number; log?: (text: string) => void }`
- `FakeEndpoint`: a server on `127.0.0.1` with `start(): Promise<string>`, `requests`, a list of `replies` (status, headers, body, delay) and `stop()`

- [ ] **Step 1: Tests for addresses.**
  - `https://a.example/v1/`, `…/v1/chat/completions` and ` https://a.example/v1 ` all give `https://a.example/v1`.
  - No scheme: `http://` for local hosts, otherwise `https://`. Null for `ftp:`, an empty text, or an address with a user name in it.
  - Local: `localhost`, `127.*`, `::1`, `10.*`, `172.16-31.*`, `192.168.*`, `fc00::/7`, `*.local`, and names without a dot.
- [ ] **Step 2: Tests for the translator, against `FakeEndpoint`.**
  - The body has exactly `model` and `messages`: the relative prompt as `system`, then `user` with `image_url` (`data:image/png;base64,…`) and `text`
    (the context as JSON). `Authorization: Bearer KEY` with a key, no such header without.
  - A good answer gives the result with boxes on the original picture, also when `content` is a list of text parts.
  - 401 and 403: `auth` with the server's words. 402: `limit`, `resetsAt: null`. 404: `unavailable`. 500: `process`.
  - 429 with `Retry-After: 90` or a date: `resetsAt` accordingly. Without: 1, 2, 4, 8, 10, 10 minutes for refusals in a row; a good answer starts over at 1.
  - Status 200 with `{"error": {"code": 429, …}}` counts as that status; without a number as `process`.
  - Empty or missing content: `malformed`. No server: `process` with "Could not reach HOST".
  - A redirect to a second `FakeEndpoint` is `unavailable`, and that one received nothing.
  - An error that repeats the key shows `[key]` instead. Messages are cut at 300 characters and are plain text.
  - No answer within `timeoutMs`: `timeout`, and the server sees the connection close. `stop()` ends a request under way.
  - Two calls to `translate` reach the server one after the other. `refreshUsage()` gives null.
- [ ] **Step 3: Run them; they fail.** `npx vitest run src/endpoint`
- [ ] **Step 4: Implement.** `fetch` with `redirect: "manual"`. Default time 180 000 ms.
- [ ] **Step 5: Checks pass, then commit** `feat: translator for OpenAI-compatible endpoints`

### Task 3: Model list and tested groups

**Files:**
- Create: `src/endpoint/models.ts`, `src/shared/tested-models.ts`, `src/shared/tested-models.json` (starts as `{ "date": null, "service": null, "models": [] }`), tests

**Interfaces, produced:**
- `type Group = "recommended" | "usable" | "not-recommended"`
- `interface TestedModel { name: string; group: Group; misread: number; placed: number; answered: number; seconds: number; note: string | null }`
- `groupOf(m: Pick<TestedModel, "misread" | "placed" | "answered" | "seconds">): Group`; the numbers are fractions, apart from `seconds`
- `findTested(name: string): TestedModel | null`
- `interface ListedModel { name: string; tested: TestedModel | null }`
- `listModels(connection, signal): Promise<{ ok: true; address: string; models: ListedModel[] } | { ok: false; message: string }>`

- [ ] **Step 1: Tests.**
  - Groups at the limits: misread 0.02, placed 0.85, answered 1, 15 s is recommended. One of 0.021, 0.84, 0.99 or 15.1 s makes it usable.
    Misread 0.051 or answered 0.89 makes it not recommended.
  - The committed JSON file is valid, and no entry has a better group than `groupOf` gives. A lower one needs a `note`.
  - `google/gemma-4-31b-it` matches `gemma-4-31b-it` and `Google/Gemma-4-31B-it`, but not `…:thinking` or `…-uncensored`.
  - Order: recommended, usable, not tested, not recommended. Tested ones by misread, then seconds; the rest by name.
  - Hidden: `capabilities.vision: false`, or `architecture.input_modalities` without `image`. Listed: neither field present.
  - `/models?detailed=true` is asked first, then `/models` if that is refused. On 404, or an answer that is no list, the same under `/v1`; `address` in the
    result is the one that worked.
  - Refusals and unreachable servers give `ok: false` with a message and never the key.
- [ ] **Step 2: Run them; they fail. Step 3: Implement. Step 4: Checks pass, then commit** `feat: model list with tested groups`

### Task 4: Key, settings and switching

**Files:**
- Create: `src/main/key-file.ts` and test
- Modify: `src/core/store.ts`, `src/main/data-folder.ts` (also says whether it is portable), `src/main/controller.ts`, `src/main/main.ts`, `src/main/ipc.ts`, `src/shared/state.ts`,
  `src/shared/commands.ts`, `src/shared/bridge.ts`, `src/preload/preload.ts`, their tests, `tests/e2e/app.ts`

**Interfaces, produced:**
- Settings: `translator: "claude" | "endpoint"` (default `"claude"`), `endpoint: { address: string | null; model: string | null }` (default both null)
- `class KeyFile`, constructor `{ file: string; crypt: { encrypt(text: string): Uint8Array; decrypt(data: Uint8Array): string } | null }`; `load(): Promise<string | null>`,
  `save(key: string | null): Promise<void>`, `readonly isEncrypted: boolean`. `crypt` is null in portable mode or without a key store
  (on Linux also when `safeStorage.getSelectedStorageBackend()` is `basic_text`)
- `AppState.translator: "claude" | "endpoint"` and `AppState.endpoint: { address: string | null; host: string | null; model: string | null; hasKey: boolean; keyIsEncrypted: boolean; isOpen: boolean }`
- `Problem` gains `"no-endpoint"`
- Commands: `set-translator { translator }`, `set-endpoint { address?: string; model?: string }`, `set-endpoint-key { key: string | null }`
- Bridge: `models(): Promise<ModelList>`, the result of `listModels`
- `ControllerOptions.makeTranslator` splits into `makeClaude` and `makeEndpoint(connection: Connection & { model: string }): Translator`; new `keyFile`

- [ ] **Step 1: Tests for the key file.** Round trip with and without `crypt`; the plain file has mode 600 on Linux; a damaged or undecryptable file gives null;
  saving null deletes the file; the key is not found in an encrypted file.
- [ ] **Step 2: Tests for store and controller.**
  - A settings file of version 0.1.0 loads, with `translator: "claude"`.
  - With an endpoint chosen, neither `findClaude` nor `readAccount` is called, also not on focus.
  - Without address or model, capturing gives `no-endpoint`; with both, it translates with no key as well.
  - Switching during a request: the capture is translated once by the new translator. Pauses by `limit`, `auth` and `account` end; `user` and `restart` stay.
  - A new origin deletes the key before anything is sent there; another path on the same origin keeps it.
  - Saving a key, a model or an address makes a new translator, and ends an `auth` pause.
  - Resume after 401 or 402 asks the endpoint again.
  - `JSON.stringify(controller.state)` never contains the key.
- [ ] **Step 3: Run them; they fail. Step 4: Implement.** `#check` splits by translator; the Claude part moves unchanged.
- [ ] **Step 5: End-to-end test.** Prepared with an endpoint at `FakeEndpoint`: a capture is translated, and the text appears. The stand-in for Claude was never started.
- [ ] **Step 6: Checks and `npm run e2e` pass, then commit** `feat: choose an endpoint instead of Claude Code`

### Task 5: The window

**Files:**
- Create: `src/renderer/TranslatorSettings.tsx`, `src/renderer/ModelPicker.tsx`
- Modify: `src/renderer/Settings.tsx`, `App.tsx`, `AccountPanel.tsx`, `messages.ts`, `FactSettings.tsx`, `WindowPicker.tsx`, `styles.css`
- Test: `src/renderer/messages.test.ts`, `tests/e2e/endpoint.spec.ts`, existing e2e tests

**Interfaces:** consumes the state, commands and bridge of Task 4 and `ListedModel` of Task 3.

- [ ] **Step 1: Tests for messages.** `failureText(failure, translator)` and `pauseText(state)` name "Claude" or "the endpoint", and add the server's message where there is one.
  A refused key reads "Translation is paused: the endpoint refused the request. SERVER'S WORDS".
- [ ] **Step 2: End-to-end tests.**
  - First start: "What should translate?" offers "Claude Code" (then the folder choice of today) and "An endpoint" (then the fields). Nothing was sent before a choice.
  - Settings: address, key and model can be entered and survive a restart. After saving, the key field is empty and says "Saved". "Remove" works.
  - The model list shows its groups in order with headings, search narrows it, a typed name that is not in the list can be used, and an unreachable
    endpoint shows its message while typing still works.
  - "Pictures are sent to HOST." is shown; a warning appears for a key over open `http`, and for a key that is kept as plain text.
  - The bottom shows "MODEL · HOST" without usage; a click opens these settings.
  - A 403 pauses with the server's words; Resume asks again; after deleting that capture the next one is translated.
  - Text from the server with HTML in it is shown as text.
- [ ] **Step 3: Run them; they fail. Step 4: Implement.** The section "Claude" becomes "Translator", as sketched in the design. The list is loaded when the section opens or address or key change.
- [ ] **Step 5: Look at screenshots** at 340 and 460 pixels width, with long model names.
- [ ] **Step 6: Checks and e2e pass, then commit** `feat: settings for endpoints`

### Task 6: Testing models again

**Files:**
- Create: `src/core/score.ts` and test; `tools/model-test/run.ts`, `pace.ts` and test, `draw.ts`, `pictures/*.png` and `*.json`; `docs/model-testing.md`
- Modify: `tsconfig.json` (include `tools`), `package.json` (script `test-models`), Vitest settings if `tools` is not found

**Interfaces, produced:**
- `interface Truth { width: number; height: number; context: ContextPayload; texts: { text: string; box: Box }[] }`
- `score(result: TranslationResult, truth: Truth): { characters: number; misread: number; texts: number; found: number; placed: number }`. Placed: every edge
  within 4.5% of the picture's size
- `class Pace`, constructor `{ atOnce: number; now(): number; wait(ms: number): Promise<void> }`; `run<T>(model: string, work: () => Promise<{ refused: { retryAfterMs: number | null } | null; value: T }>): Promise<T>`;
  throws `StoppedError` after 5 refusals in a row

- [ ] **Step 1: Tests for scoring.** Exact text scores 0 misread; spaces, quotation marks and full-width forms do not count; a missing text counts with all its characters; a text merged into a
  larger block counts as read but not as placed; an edge off by 4.4% is placed and by 4.6% is not; a picture without text expects no blocks, and each one found counts as misread.
- [ ] **Step 2: Tests for the pace,** with a clock made for tests: never more than 4 at once, also when 10 are asked for; one per model; 1 s between starts; a refusal holds back every model for the
  server's time, otherwise 30 s, 60 s, 120 s…; the refused request is repeated; a success resets the count; the fifth refusal in a row stops everything.
- [ ] **Step 3: Tests for the script,** started as its own process against `FakeEndpoint`: it shows the number of requests and sends nothing without a yes (or `--yes`); a second start asks only for what is missing;
  it stops at 401 and 402; the key is in none of its files or outputs.
- [ ] **Step 4: Run them; they fail. Step 5: Implement.** `npm run test-models -- --models a,b [--runs 3] [--at-once 4]`, with `ENDPOINT_URL` and `ENDPOINT_KEY` from
  `node --env-file`. It uses `EndpointTranslator`'s prompt and request code and 60 s per answer. Raw answers go to a git-ignored folder; a table, samples of translations and entries for the JSON
  file are printed.
- [ ] **Step 6: Draw the 8 pictures** of the design with `draw.ts` and look at each.
- [ ] **Step 7: Write `docs/model-testing.md`:** purpose, setup of the key outside the repository, asking the user first, the command, the limits and why they exist (40 at once were refused on
  2026-12-30), the group rules, reading samples, adding a model or picture, updating the list, and what the numbers do not say.
- [ ] **Step 8: Checks pass, then commit** `feat: repeatable model test that is gentle on endpoints`

### Task 7: Results and test button

**Files:**
- Modify: `src/shared/tested-models.json`, `docs/endpoint-design.md` (results), `src/main/controller.ts`, `ipc.ts`, `src/shared/bridge.ts`, `src/preload/preload.ts`, `src/renderer/TranslatorSettings.tsx`, `electron-builder.config.ts` if needed
- Create: `assets/model-test.png` and `.json` (one of the drawn pictures, 12 texts)
- Test: controller test, `tests/e2e/endpoint.spec.ts`

**Interfaces, produced:** bridge `testModel(): Promise<{ ok: true; texts: number; read: number; placed: number; seconds: number } | { ok: false; message: string }>`

- [ ] **Step 1: Ask the user** for permission for the full run: 10 models, 8 pictures, 3 runs, 240 requests. Then run it, read the samples, and fill in the JSON file.
- [ ] **Step 2: Tests for the button.** One click sends one request; it waits for a capture under way, and a capture made meanwhile waits for it; the button is disabled until the answer; the
  result reads "Read 11 of 12 texts, placed 10 of 12, 6.2 s"; a failure shows its message; no capture, fact or group changes; the picture is found in the packaged app.
- [ ] **Step 3: Run them; they fail. Step 4: Implement.**
- [ ] **Step 5: Checks and e2e pass, then commit** `feat: tested models and a test button`

### Task 8: Documents, packages and review

**Files:** `README.md`, `docs/design.md`, `docs/feasibility.md`, `package.json` (description, version 0.2.0)

- [ ] **Step 1: README:** setup with either translator, local programs, what is sent and to whom, where the key is kept, and the portable folder's warning.
- [ ] **Step 2: `design.md`:** translators, the list of non-goals, and links to the documents of this branch.
- [ ] **Step 3: One independent review** of the whole branch, then one round of fixes, each with a test that failed first.
- [ ] **Step 4: Build both packages from the branch** as a draft or artifact, not as a release.
- [ ] **Step 5: Ask the user to test:** Nano-GPT with a real game on KDE and Windows, restart (the key is still there), switching to Claude and back, and a local program if they have one.
- [ ] **Step 6: Ask the user** about merging and releasing.
