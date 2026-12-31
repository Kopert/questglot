---
status: idea
---

# Small local models that find no text

On 2026-12-30 the user tried `qwen3-vl:8b-instruct-q8_0` with Ollama. The built-in test read 12 of 12 texts, but on one capture of a game the model
answered that there was no text. An easier capture worked.

This is probably the model. The prompt does allow an empty answer, though, and a small model may take that way out too easily. An idea is to word that
part more firmly. The prompt is shared with models that work well, so a change needs a new run of the [model test](../model-testing.md), with the
user's permission, and the picture without text must still come back empty.
