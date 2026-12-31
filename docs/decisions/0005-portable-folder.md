# A folder switches portable mode on

- Date: 2026-12-30
- Status: accepted

**Decision:** if a folder named `Questglot data` lies next to the program, everything is stored in it. There are exactly three downloads: an `.AppImage`, an
installer and a `.zip`.

**Why:** one rule for both systems, and no extra package that differs only in where it stores data. Decided by the user.

**Costs:** the folder holds the Claude login, and the key of an endpoint as plain text, because key stores belong to one computer. The README and Settings
say so. The Windows installer must keep the folder when it updates or uninstalls.
