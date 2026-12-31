---
status: ready
---

# A half-written answer stops the model test

`tools/model-test/run.ts` saves each answer to a file and reads them when it goes on. If it was killed while writing, that file is not valid JSON, and the next
run stops with an unclear error. It should treat the file as missing and ask again. Until then: delete the file.
