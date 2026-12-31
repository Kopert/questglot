# Architecture

How the app works today. These files describe the code as it is; update them in the same pull request as a change. Why things were decided is
in [decisions](../decisions/) and the dated [designs](../specs/).

Read this page, then only what a change touches:

- [app.md](app.md): processes, state, the window, storage, portable mode
- [queue-and-context.md](queue-and-context.md): captures, redo, pauses, facts, and what is sent with a picture
- [translators.md](translators.md): Claude Code, endpoints, checking answers, account and key
- [desktop.md](desktop.md): capture, cropping, shortcuts, URLs, "On top", and what is special about KDE and Windows
- [ops.md](ops.md): builds, tests, GitHub, packages

## The way of a capture

1. A button, a shortcut or a URL calls `Controller.run("capture")` (`src/main/controller.ts`).
2. The window takes the current frame of the video stream, cuts off what is not the game, shows it at once and encodes it as PNG in a worker.
3. `Queue.add` (`src/core/queue.ts`) saves the picture to disk before anything else happens.
4. The queue takes the oldest waiting capture, builds the context and hands both to the translator in use.
5. The answer is checked, saved with the capture, and its changes to the known facts are applied within the limits.
6. Every change sends the whole `AppState` to the window, which only draws it.

## Folders

| Folder | Holds | May import Electron |
|---|---|---|
| `src/shared` | Types, limits, commands, the state, and the list of tested models: used on both sides | no |
| `src/core` | Queue, context, facts, storage, checking answers, prompt, scoring | no |
| `src/claude` | Claude Code: process, environment, account, usage | no |
| `src/endpoint` | OpenAI-compatible endpoints: address, requests, model list | no |
| `src/main` | Electron's main process. `controller.ts` holds what the app does and is free of Electron | yes |
| `src/main/platform` | What differs between Windows, KDE and other desktops | only `on-top.ts`, and only types |
| `src/preload` | The bridge between window and app | yes |
| `src/renderer` | The window, in React | no |
| `tools/model-test` | The test of models and its pictures | no |
| `tools/kde-test` | Tries the packaged app in a separate Plasma session | no |

## Where things are defined once

- Actions (capture, previous, next, view, redo): `src/shared/actions.ts`. Their names are part of the URLs and of KDE's shortcuts, so do not rename them.
- Limits of a request: `src/shared/limits.ts`
- What the window may ask for: `src/shared/commands.ts`, and what it shows: `src/shared/state.ts`
- What is on disk: the schemas in `src/core/store.ts`
- The prompt: `src/core/prompt.ts`, for both translators
- Name and ID of the app: `src/shared/identity.ts`
- Results of tested models: `src/shared/tested-models.json`
