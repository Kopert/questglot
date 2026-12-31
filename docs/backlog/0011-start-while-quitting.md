---
status: ready
---

# Starting the app while it quits

A second start brings the first window forward. If the first app is just quitting, its window may already be closed, and the handler in `src/main/main.ts` then
uses it anyway and throws.
