# Development

For people and agents who change Questglot. How the app works is in [docs/architecture](docs/architecture/README.md); the rules for agents
are in [AGENTS.md](AGENTS.md).

## Setup

Node.js 24 or newer (GitHub uses 26) and Git. Then `npm ci` and `npm run dev`. The app from `npm run dev` uses the same data folder as an
installed one unless you start it with another:

    npm run build && npx electron . --user-data-dir=/tmp/questglot-try

The other commands are listed in [AGENTS.md](AGENTS.md#commands).

## Tests

- **Unit tests** sit beside their module as `<name>.test.ts`.
- **Window tests** are in `tests/e2e`. They start the real app through X11 with a data folder of its own; the app's own window plays the game.
  While a test is expected to fail, `E2E_WAIT=1500` makes it fail sooner. `npm run e2e -- <name>` runs one file.
- **Stand-ins:** `tests/fake-claude/fake-claude.mjs` speaks the messages of Claude Code, `tests/support/fake-endpoint.ts` those of an endpoint.
  Both can also refuse, stall and answer nonsense.
- **Models:** [docs/model-testing.md](docs/model-testing.md). This uses a real endpoint and needs its owner's permission each time.

## What only a real desktop shows

Automated tests do not cover these, so test them by hand when a change touches them, and before a release:

- choosing a window, with the system's picker on Wayland and the app's own list on Windows
- shortcuts pressed while a game has the focus
- the login of Claude Code in a terminal
- storing the key of an endpoint: Windows, KDE's wallet, and portable mode, where it is plain text
- "On top" on KDE Wayland
- updating over the last release, with existing data. A new action makes KDE ask about shortcuts once more.

KDE's behaviour can be tried without touching the real desktop, in a separate Plasma session with its own D-Bus, home and settings folders.
Shortcuts need the packaged app there, because KDE accepts them only from an app with a desktop entry.

## Releasing

Only when the user says so.

1. In the pull request, raise `version` in `package.json` (`npm version <x.y.z> --no-git-tag-version` also changes the lockfile).
2. Build a private draft from the branch: `gh workflow run release.yml --ref <branch>`. It runs the unit tests on Linux and Windows, builds
   the packages, tests the installer, and makes a draft release that only the owner sees. An older draft of the same version stays beside it,
   so delete that one first. A draft and a published release can share a tag: delete by the ID of the draft, and never a published release.
3. The user tests the files of that draft.
4. Merge. Since squashing makes a new commit, the tag has to point to a commit on `master`: build the draft again from `master`, or set its target
   there when the content is the same. Wait until the Check workflow on `master` has passed.
5. Write the release notes: what is new, what is fixed, what happens when updating, and the files. Then
   `gh release edit v<x.y.z> --notes-file <file> --draft=false --latest`.
6. Publishing creates the tag, which starts the Release workflow once more. Cancel that run, or it leaves a second draft
   ([backlog](docs/backlog/0014-second-draft-after-publishing.md)).
7. Check that the files can be downloaded without a login and have the digests that were tested.

## Dependencies

Dependabot opens one grouped request a week for npm and one for GitHub Actions. Electron is the one to test on real desktops, since
capture and shortcuts depend on it.
