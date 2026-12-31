---
status: done
---

# A redo key changed in KDE is not saved

Done: all actions are compared. Checked with the packaged app by the scenario `key-changed-in-kde` of [the KDE tests](../kde-testing.md). What follows is the note it started from.

When keys change in KDE's own settings, `Controller.shortcutKeysFound` compares them with the saved ones and skips saving when nothing differs. It compares
capture, previous, next and view, but not redo. So if only the key for "Translate again" changes there, the app shows and uses the new one, but
`settings.json` keeps the old.

Effect: small, since KDE's list counts. The old key is still treated as taken when another action is set, and is what the app would ask for if KDE's
entries were removed.

Fix: compare all of `ACTIONS`, so that the next action cannot be forgotten. Found while reading the code on 2026-12-30.
