---
status: ready
---

# One failed call switches "On top" off

On KDE Wayland, "On top" is applied at the start through a KWin script. If that call fails once, the checkbox is disabled for this run and the setting is saved
as off, so it is lost for later starts too. See `Controller.setOnTop`.
