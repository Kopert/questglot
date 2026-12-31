---
status: done
---

# A full disk leaves translation paused with a misleading reason

Done: a failed save no longer stops the new connection. What follows is the note it started from.

Changing the translator or endpoint pauses the queue, saves, then connects again. If saving fails, such as on a full disk, connecting never happens. The
queue stays paused and says that the login or endpoint is missing, until the user presses Resume. See `Controller.#reconnect`.
