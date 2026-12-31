---
status: ready
---

# A full disk leaves translation paused with a misleading reason

Changing the translator or endpoint pauses the queue, saves, then connects again. If saving fails, such as on a full disk, connecting never happens. The
queue stays paused and says that the login or endpoint is missing, until the user presses Resume. See `Controller.#reconnect`.
