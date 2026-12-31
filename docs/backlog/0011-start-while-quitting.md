---
status: done
---

# Starting the app while it quits

Done: the app starts again when it has ended. Checked with the packaged app by the scenario `start-while-quitting` of [the KDE tests](../kde-testing.md). What follows is the note it started from.

A second start brings the first window forward. If the first app is just quitting, its window may already be closed, and the handler in `src/main/main.ts` then
uses it anyway and throws.
