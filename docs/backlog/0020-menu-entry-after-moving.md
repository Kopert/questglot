---
status: done
---

# KDE's menu entry starts the app where it used to be

Done: the entry is replaced by a new file, which KDE notices. Checked with the packaged app by the scenario `moved` of [the KDE tests](../kde-testing.md). The
README explains moving, updating and removing the AppImage. What follows is the note it started from.

The user moved the AppImage and started it once from its new place, but the menu entry still gave an error about the old one (0.2.1, KDE Plasma).
`kbuildsycoca6` helped. KDE keeps a copy of all entries and looks only at the time of their folder to see whether something changed. The app
rewrote the entry in place, and that does not change the time of the folder.
