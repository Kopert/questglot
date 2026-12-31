---
status: done
---

# One failed call switches "On top" off

Done: the wish is kept, and the window offers to try again. Checked with the packaged app by the scenario `on-top` of [the KDE tests](../kde-testing.md). What follows is the note it started from.

On KDE Wayland, "On top" is applied at the start through a KWin script. If that call fails once, the checkbox is disabled for this run and the setting is saved
as off, so it is lost for later starts too. See `Controller.setOnTop`.
