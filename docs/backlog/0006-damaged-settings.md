---
status: ready
---

# Damaged settings are reset without a word

If `settings.json` has one invalid value, all settings start afresh. A copy is kept as `settings.json.damaged`, but the window does not say so. The user
should be told, and perhaps only the invalid part be reset.
