---
status: done
---

# Tools for testing on KDE in the repository

Done: `tools/kde-test`, described in [Testing on KDE](../kde-testing.md). What follows is the note it started from.

Shortcuts on KDE were tested in separate Plasma sessions, with scripts that start a session, send real key presses, take pictures and read the app's state.
The window tests were also run on an invisible screen, so that they do not disturb the desktop. Those scripts were never part of the repository, so
the next agent has to write them again.

To decide: whether to clean them up and add them under `tools/`, with a short guide.
