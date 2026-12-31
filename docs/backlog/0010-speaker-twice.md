---
status: ready
---

# A speaker's name can be sent twice

`storyLine` in `src/core/context.ts` puts the speaker before each translation. When the translation already begins with the name, the context says
"Chief: Chief: …". The window avoids this for what it shows, but the context does not. It costs a few characters of the limit.
