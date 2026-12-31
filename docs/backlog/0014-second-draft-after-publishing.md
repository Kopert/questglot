---
status: ready
---

# Publishing leaves a second draft

Publishing a draft creates its `v*` tag, and that tag starts `release.yml` again, which makes another draft of the same version. For now the run is cancelled
by hand (see [DEVELOPMENT.md](../../DEVELOPMENT.md#releasing)).

Fix: start the workflow only by hand, since that is how releases are made.
