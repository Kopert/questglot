---
status: done
---

# Publishing leaves a second draft

Done: `release.yml` starts only by hand. What follows is the note it started from.

Publishing a draft creates its `v*` tag, and that tag starts `release.yml` again, which makes another draft of the same version. For now the run is cancelled
by hand (see [DEVELOPMENT.md](../../DEVELOPMENT.md#releasing)).

Fix: start the workflow only by hand, since that is how releases are made.
