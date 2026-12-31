---
status: done
---

# A half-written answer stops the model test

Done: such a file counts as missing, so the picture is asked for again. What follows is the note it started from.

`tools/model-test/run.ts` saves each answer to a file and reads them when it goes on. If it was killed while writing, that file is not valid JSON, and the next
run stops with an unclear error. It should treat the file as missing and ask again. Until then: delete the file.
