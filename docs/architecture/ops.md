# Builds, tests and packages

How to do these things is in [DEVELOPMENT.md](../../DEVELOPMENT.md).

## Build

Vite makes three builds into `build/`: the main process, the preload script (CommonJS, because it is sandboxed) and the window. Libraries are part of the
build, so the package carries no `node_modules`. Tests and scripts run the TypeScript files directly.

## Tests

- Vitest for modules, Playwright for the real window. Neither uses a real account or endpoint.
- The stand-in for Claude Code is a script. On Windows it is packed into a real `.exe` before the unit tests, because scripts cannot be started there.
- With `APP_TEST=1`, and only when not packaged, the app captures its own window instead of asking for one.
- The window shows a change before it is saved. A window test that reads a file after a click therefore waits with `expect.poll`.
- On GitHub, `tests/e2e/warm-up.ts` starts the app once before the window tests, because the first start on a fresh machine can be slow.
- [Tests on KDE](../kde-testing.md) run by hand, with the packaged app in a separate Plasma session.
- The D-Bus client is also tested against a real, private `dbus-daemon` where one is installed.

## GitHub

- **Check** (`check.yml`): types, lint, unit and window tests on Linux, for pull requests and `master`. Changes to documents alone do not start it.
- **Release** (`release.yml`): only by hand. Checks and unit tests on Linux and Windows, both packages, a test of the installer, and a
  **draft** release. Publishing is done by hand.
- Dependabot: one grouped request a week.

## Packages

`electron-builder.config.ts`: one `.AppImage` for Linux; an installer (`-setup.exe`) and a `.zip` for Windows. They are not signed, and the app does not
update itself.

- `assets/installer.nsh` keeps `Questglot data` when an update or the uninstaller removes the program folder. `scripts/test-installer.ps1` checks it.
- One picture of the model test is packed with the app, for "Test this model".
- On KDE the packaged app writes its desktop entry and icon to the user's data folder, in portable mode too. A changed entry replaces the old
  file, because KDE does not notice one that is rewritten in place.
