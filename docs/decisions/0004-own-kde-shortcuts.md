# The app registers its own shortcuts on KDE

- Date: 2026-12-30
- Status: accepted

**Decision:** on KDE Wayland the app registers one named shortcut per action over D-Bus, instead of using Electron's global shortcuts.

**Why:** Electron's stopped working after every restart of the app: KDE still lists them, Electron then does not bind them again, and KDE ignores them. Named
shortcuts also appear in KDE's settings with a meaning, and can be changed there.

**Costs:** a small D-Bus client of our own, and KDE asks the user once more whenever a version adds an action. Keep the names of actions as they are.

Do not go back to Electron's shortcuts on KDE without testing a restart of the packaged app. Evidence: [notes](../notes/2026-12-29-feasibility.md).
