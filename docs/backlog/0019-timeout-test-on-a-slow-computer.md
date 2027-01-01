---
status: done
---

# A test fails when the computer is slow

Done: the test lets the time pass itself, once the request has arrived. The test for stopping waits longer for its request. What follows is the note it
started from.

"a request that hangs times out" in `src/claude/translator.test.ts` gives the stand-in for Claude Code 200 ms, its start included. On 2027-01-01 it failed
once on a busy computer, and it always fails when the start is delayed by 300 ms. The app is not affected: it waits much longer.
