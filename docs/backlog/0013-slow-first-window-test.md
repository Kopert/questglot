---
status: done
---

# The first window tests can time out on GitHub

Done: on GitHub the app is started once before the tests (`tests/e2e/warm-up.ts`), and the run says how long that took. What follows is the note it started from.

On 2026-12-30 the check of `master` failed because the first two window tests waited more than 5 seconds for the first window to draw. The same code
passed on the second run. In an earlier run that passed, the same two tests took over 8 seconds instead of the usual 2 to 3.

Likely cause: the first start of Electron on a fresh machine is sometimes slow. Ideas: start the app once before the tests, or wait longer on GitHub only.
A longer wait everywhere would make real failures slower.
