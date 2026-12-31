# Queue and context

## Queue

`src/core/queue.ts`. Every capture is saved first, then translated one at a time and in order, so each can use the lines before it.

| State | Meaning |
|---|---|
| `waiting` | Saved, not translated yet. Also a capture that is to be translated again. |
| `translating` | Under way. After a restart it counts as waiting. |
| `done` | Has a translation. With a `failure` beside it, a later try failed and this is the translation from before. |
| `failed` | Has none. Later captures go on. |

- **The same picture again** is not added a second time. If the last one failed, it is tried again.
- **Errors:** `process`, `timeout` and `malformed` are tried twice. `unavailable` is not, because trying again would not help.
- **Redo** puts a `done` or `failed` capture back to `waiting` and does nothing while it waits or is translated. The old translation stays until a usable
  one replaces it. The queue takes the oldest waiting capture, so a redone one goes before newer ones.
- **Another game or translator chosen meanwhile:** the answer of the old one is not mixed in; the capture waits again.

### Pauses

| Reason | Ends |
|---|---|
| `limit` | At the time the translator gave, at least a minute later, or by Resume |
| `auth` | When a login or endpoint is usable again |
| `account` | When the user confirms the other Claude account |
| `restart` | By Resume. Unfinished captures of the last run never start by themselves. |
| `user` | By Resume |

A capture that ran into `limit` or `auth` goes back to waiting and is not lost.

## Context

`src/core/context.ts`. With each picture, the translator is told only:

- the languages
- up to 30 **known facts**, 2,000 characters in all
- the **last 8 captures with story text**, 1,500 characters in all, original and translation. Menus and titles are left out.

For a redone capture these are the lines before it, with today's facts. The numbers are in `src/shared/limits.ts`. Nothing else is remembered:
Claude Code's conversation is cleared before each picture, and endpoints keep none.

## Facts

`src/core/facts.ts`. The model returns small changes (add, replace, remove) with its translation, so this costs no extra request.

- Removals are applied first, so that merging facts works in any order.
- A change that does not fit is dropped, and the next request asks the model to condense (`condenseFacts`).
- Facts the user wrote or edited are locked: the model cannot change them, and they are always sent. If they need room, the oldest unlocked ones go.

## Corrections

When a capture completes the sentence of the last story line, the model may return a better translation of that line. It replaces the old one,
marked "updated", but only if that capture has a single text. A redone capture corrects nothing before it.
