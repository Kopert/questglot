# Questglot: agent guide

Questglot is a desktop app for Windows and Linux that captures the window of a game, translates its text with an AI model, and shows the
translation below the picture or drawn over it. It translates through the user's own Claude Code login or through any OpenAI-compatible
endpoint. It is developed by AI agents; the user decides, and tests on real desktops.

Start with [docs/architecture/README.md](docs/architecture/README.md) (how it works; then only the files a change touches) and
[docs/roadmap.md](docs/roadmap.md) (what is released and what may come next).

## How we work

1. The user describes a bug or a wish. Record it in `docs/backlog/`.
2. For work that is not trivial: brainstorm, then a design in `docs/specs/`, then a plan in `docs/plans/`, each approved by the user. An
   approved design is not reopened. If it turns out to have a real problem, tell the user before changing course.
3. Build on a branch, never on `master`. Write the test first and watch it fail.
4. Run all checks (see Commands). Look at screenshots of anything that changes the window.
5. Open a pull request. **Every change goes through one, documentation too,** because pull requests are the record of what was tested.
   Its description says what changed, which checks ran with what result, and what the user should test. Add the user's results when they come.
6. The user tests on real desktops where that matters: capture, shortcuts, login and key storage, on KDE Plasma (Wayland) and Windows.
   Give them a file to copy and short, numbered steps.
7. Merge only when the user says so: `TZ=UTC gh pr merge <n> --squash --delete-branch`, then check with
   `git log -1` that the new commit carries a time in UTC. The pull request also updates the living documents.
8. Releases are described in [DEVELOPMENT.md](DEVELOPMENT.md). Publishing one always needs the user's word.

## Rules

**Accounts, keys and limits**
- Automated tests never use a real Claude account or a real endpoint. They run against the stand-ins in `tests/`.
- Ask the user before anything that uses a noticeable part of their Claude limits, and before **every** run against a real endpoint.
- Do not strain an endpoint. The limits in `tools/model-test/pace.ts` are not to be raised. See [docs/model-testing.md](docs/model-testing.md).
- Keys stay outside the repository. Never print them or put them in a command, a log, a commit or a chat.

**This repository is public**
- No personal details, account information, usage figures or names of private projects, and no pictures of commercial games. Pictures for
  tests are drawn for this project.
- `README.md` says near its top that the app is developed by AI agents. That stays.

**What the app must never do**
- Use a Claude account the user did not choose, or send the key to another server than the one it was entered for.
- Send pictures anywhere except to the chosen translator.
- Lose a capture because the translator was slow, unavailable or over its limit.
- Claim that something works, such as a shortcut, when it does not know.
- Beep, or set shortcuts by itself. There are no default shortcuts.
- Show usage or cost for endpoints.

**Code**
- TypeScript in its strictest settings, run by Node.js without a build in tests and scripts: no `enum`, `namespace` or parameter properties,
  and relative imports end in `.ts` or `.tsx`. No `any`, no `!`, no unsafe assertions. Do not use typescript-eslint: it did not support
  TypeScript 7 when this was decided.
- `src/core`, `src/claude`, `src/endpoint` and `src/shared` never import Electron. What the app does lives in `src/main/controller.ts`,
  which does not import it either.
- Everything from outside (files, the window, Claude Code, endpoints, D-Bus) is checked with Zod before it is used.
- Text from a model or a server is only ever shown as plain text.
- The name and ID of the app are defined only in `src/shared/identity.ts`.
- Settings files and captures of older versions keep loading: a new field gets a default.

**Working on the user's computer**
- Never use Ctrl+Alt+F1 to F12 in tests: they switch the console.
- Stop only processes you started, by their ID.
- Never install system packages yourself; ask the user.

**Texts and commits**
- Documents, comments and texts in the app are in plain, short English.
- Commits follow Conventional Commits and carry times in UTC: `TZ=UTC git commit`.

## Documents

- **Living,** updated in the same pull request as the change: `README.md` (for users), `AGENTS.md`, `DEVELOPMENT.md`,
  `docs/architecture/`, `docs/roadmap.md`, `docs/model-testing.md`, `docs/kde-testing.md`.
- **Backlog:** `docs/backlog/`, one numbered file per item with a status. See [its README](docs/backlog/README.md).
- **History,** dated and not edited except for links: `docs/specs/`, `docs/plans/`, `docs/notes/`. They say what was decided or found then.
  Where they differ from `docs/architecture/`, the architecture is right.
- **Decisions:** `docs/decisions/`, short records of choices that are not to be undone by accident. A new record replaces an old one.

New designs and plans are named `YYYY-MM-DD-topic.md` in `docs/specs/` and `docs/plans/`, also when a skill suggests another place.

## Commands

| Command | What it does |
|---|---|
| `npm ci` | Installs what the lockfile says |
| `npm run dev` | Builds and starts the app |
| `npm run check` | Types and lint |
| `npm test` | Unit tests |
| `npm run e2e` | Builds, then tests the real window with Playwright. It opens windows on the desktop. |
| `tools/kde-test/e2e.sh` | The same on an invisible screen, on a computer with Plasma |
| `tools/kde-test/session.sh <scenario>` | Tries a packaged app in a separate Plasma session: [docs/kde-testing.md](docs/kde-testing.md) |
| `npm run dist:linux`, `npm run dist:win` | Builds packages into `dist/` |
| `npm run test-models` | Sends requests to a real endpoint. Only with the user's permission for that run. |
| `npm run try-claude` | Translates one picture with a real Claude account. Only with the user's permission. |

GitHub runs `check`, `test` and `e2e` on Linux for pull requests and for `master`, except when only documents changed.
