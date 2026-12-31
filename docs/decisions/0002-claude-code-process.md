# Claude through a Claude Code process, with a chosen account

- Date: 2026-12-29
- Status: accepted

**Decision:** the app runs the installed Claude Code in the background, with an account that the user chose for Questglot. Every variable that could switch the
account or provider is removed for that process. If the account changes unexpectedly, translation pauses until the user agrees.

**Why:** it uses the subscription that people already have. The computer's default account may belong to other work, and using a wrong one is the worst thing
this app could do.

**Instead of:** the paid API (separate cost) and MCP (lets Claude call the app, not the app call Claude).

**Costs:** users must install Claude Code, and its messages may change between versions. Unfamiliar ones are shown as unknown, never guessed.
