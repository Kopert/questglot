---
status: done
---

# Portable mode leaves an empty folder

Done: in portable mode Electron is not asked for the usual folder any more, which is what created it. What follows is the note it started from.

In portable mode on Linux, Electron still creates an empty `~/.config/Questglot`, because the app learns the usual path before it changes it. Harmless.
