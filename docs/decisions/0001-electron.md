# Electron and TypeScript

- Date: 2026-12-29
- Status: accepted

**Decision:** the app is built with Electron and TypeScript in its strictest settings.

**Why:** capture and global shortcuts are built in on both systems, both views of a capture are web pages, and packaging is standard.

**Instead of:** Python with Qt (separate capture and shortcut code per system, Linux capture libraries hard to bundle) and Tauri (smaller, but separate capture
code and unconfirmed shortcuts on Wayland).

**Costs:** a large download and more memory. On KDE Wayland, Electron's shortcuts and "on top" did not work after all; see
[0004](0004-own-kde-shortcuts.md).
