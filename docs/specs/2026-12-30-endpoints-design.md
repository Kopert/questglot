# Endpoints as a second translator: design

Status: approved by the user on 2026-12-30. Build plan: [2026-12-30-endpoints.md](../plans/2026-12-30-endpoints.md). Branch: `openai-endpoint`. Extends [2026-12-29-questglot-design.md](2026-12-29-questglot-design.md); what is not mentioned here
stays as it is. Items marked **(proposed)** were filled in by the agent. Everything else came from the user or was agreed with them.

## Why
Questglot shares a Claude account with other work, and long games take a large part of its limits. Many people also have access to
another model, on their own computer or through a service, but no Claude account. Nearly all of these offer the same kind of address:
an "OpenAI-compatible endpoint".

## Goals
- Translate through any OpenAI-compatible endpoint whose model can read pictures, in the cloud or on the user's computer.
- Text, translations, facts, history and both views work as they do with Claude.
- Help with choosing a model through honest test results, which a later agent or contributor can repeat.
- Claude Code stays fully supported and is what existing installations keep using.

## Non-goals
Usage or cost display for endpoints, a choice for each game, switching by itself when a limit is reached, other kinds of API,
streaming, and options for each model such as temperature or thinking.

## It has failed if
- A picture goes to a service the user did not choose, or the key goes to another address than the one it was entered for.
- The model list suggests knowledge we do not have.
- The app or the test script floods an endpoint with requests.
- Translating with Claude gets worse.

## Approaches
**Where the choice is made**

| | Gains | Costs |
|---|---|---|
| **For the whole app (picked by the user)** | Simple; always clear where pictures go | One translator at a time |
| For each game | Different models for different games | One more setting per game; easier to send pictures to the wrong place |
| Endpoint as backup for Claude | Continues when Claude's limit is reached | Uses the Claude limits first, which this is meant to avoid |

**How it is built (proposed):** a small translator of our own beside the Claude one, with one plain web request per picture. The
`openai` library would add a dependency for that single request. Pointing Claude Code at another service would still need Claude Code
installed.

**How models are listed:** the user asked for a ranking of tested models, then the rest by closeness to them. After discussion they
approved groups instead of a ranking, because small differences are within chance, and a test button instead of closeness, because
related models differed widely.

## What the trial showed (2026-12-30)
14 models at Nano-GPT, four pictures drawn for the test, the app's own prompt, one run per picture. Clean pictures; real games are harder.

- The prompt asks for boxes in pixels, which most of these models handle badly. Asked for a scale of 0 to 1000, all ten models tried
  placed most texts well.
- "Placed well" means that every edge of the box is within 4.5% of the picture's size. Boxes in long lists drift a little.
- All answers that arrived had the right form without any special option.
- 40 requests at once were partly refused as too many. 14 at once were not.

| Model (0 to 1000) | Misread characters | Placed well | Typical time |
|---|---|---|---|
| nvidia/nemotron-3.5-super-vl | 0.7% | 36 of 38 | 9 s |
| mistralai/mistral-5-flash | 0.7% | 37 of 38 | 12 s |
| deepseek/deepseek-v4.1-flash-1214 | 0.7% | 33 of 38 | 6 s |
| xiaomi/mimo-v2.6-flash | 0.7% | 36 of 38 | 38 s |
| thinkingmachines/inkling-2-mini | 1.0% | 33 of 34 | 7 s |
| meta/muse-ember-1.1 | 1.0% | 34 of 35 | 11 s |
| google/gemma-4-31b-it | 2.6% | 25 of 35 | 6 s |
| qwen/qwen3.8-27b | 4.0% | 29 of 34 | 6 s |
| google/gemma-4-26b-a4b-it | 17.5% | 31 of 34 | 15 s |
| qwen/qwen3.8-flash (one of four timed out) | 0.0% | 27 of 27 | 21 s |

## Results of the full test (2026-12-30)
Ten of these models at Nano-GPT, eight pictures, three runs each, with the finished script. None of the 240 requests was refused.

| Model | Group | Misread | Placed | Answered | Typical time |
|---|---|---|---|---|---|
| deepseek/deepseek-v4.1-flash-1214 | usable | 0.0% | 72% | 100% | 5.5 s |
| mistralai/mistral-5-flash | recommended | 0.2% | 97% | 100% | 12.1 s |
| meta/muse-ember-1.1 | recommended | 0.2% | 96% | 100% | 10.1 s |
| qwen/qwen3.8-flash | usable | 0.4% | 87% | 96% | 28.4 s |
| nvidia/nemotron-3.5-super-vl | usable | 0.9% | 81% | 100% | 8.8 s |
| google/gemma-4-31b-it | usable | 1.3% | 82% | 96% | 3.8 s |
| qwen/qwen3.8-27b | not recommended | 1.5% | 71% | 88% | 4 s |
| thinkingmachines/inkling-2-mini | usable | 1.9% | 92% | 100% | 6.3 s |
| xiaomi/mimo-v2.6-flash | usable | 3.8% | 48% | 100% | 30.5 s |
| google/gemma-4-26b-a4b-it | usable | 3.8% | 77% | 100% | 8.8 s |

- DeepSeek read every character and translated well. It is not recommended by the rules only because its boxes are too wide: fine for
  reading below the picture, less so for the translation drawn over it.
- Inkling 2 Mini has the numbers of a recommended model. It was moved down after reading the samples: in all three runs it read "missions
  in progress" as "war missions" in Korean.
- A paragraph that a model gives as one block per line counts as not placed, even when each line is in its place. This makes some
  models, such as DeepSeek and Nemotron, look a little worse than they are.

## Choosing the translator
**First start** asks what should translate, before anything is sent: "Claude Code" leads to the account choice that exists today,
"An endpoint" to the fields below. Installations that already have a Claude folder are not asked.

**Settings → Questglot → Translator** replaces the section "Claude":

    Translate with   (•) Claude Code   ( ) Endpoint

    Address   [https://example.com/v1             ]
    Key       [saved                ] [Replace] [Remove]
    Model     [deepseek/deepseek-v4.1-flash-1214 v]
              Recommended. Tested 2026-12-30: reads 99%, places 87%, about 6 s.
              [Test this model]
    Pictures are sent to example.com.

- With Claude Code chosen, the section shows its model and path as today.
- What was entered for either one is kept when switching.
- Switching stops the request under way; its capture goes back to waiting and is translated by the new translator. A pause caused by
  the old translator (login, limit) ends, one made by the user does not **(proposed)**.
- The bottom of the window shows the model and the host, such as "deepseek-v4.1-flash · nano-gpt.com", and no usage. A click opens
  this section **(proposed)**.

### Address and key (proposed)
- The address may be pasted with or without a final slash or `/chat/completions`. If nothing answers there, `/v1` is tried.
- `http://` is accepted, since local programs use it. With a key and an address outside the local network, the app warns that the key
  can be read on the way.
- The key is optional. The window never receives it, only whether one is saved. It never appears in logs or messages, also when a
  server repeats it in an error.
- A new host or port in the address removes the saved key. Redirects are not followed. So a key never reaches an address it was not
  entered for.
- The key is kept in its own file, encrypted with the system's key store (Electron's `safeStorage`). In portable mode, or where there
  is no key store, it is kept as plain text in a file only the user can read, and Settings says so. The README's warning that a copied
  portable folder contains the login then covers the key too.
- A key that cannot be decrypted counts as missing, and the app asks for it again.

## Choosing a model
The app asks the endpoint for its list when this section is opened, never on a timer. The list has a search field and these groups:

1. **Recommended**, 2. **Usable**, with the weakness, such as "slow", 3. **Not tested**, alphabetically,
4. **Tested, not recommended**, with the reason **(proposed: last, so untested ones are easier to reach)**.

- Within a tested group, better reading comes first, then speed.
- Models that the endpoint says cannot read pictures are hidden. If it does not say, they are listed. Both common ways of saying so are
  understood: `capabilities.vision` and `architecture.input_modalities`.
- Only models that the endpoint offers are listed. A name can always be typed, for endpoints without a list.
- A result is shown only for the same name, ignoring upper case and the maker's prefix (`google/gemma-4-31b-it` and `gemma-4-31b-it`).
  Variants such as `:thinking` or `-uncensored` are other models. The text names the service and the date of the test.

**Test this model** sends one built-in picture and shows what came back: "Read 11 of 12 texts, placed 10 of 12, 6.2 s", or the problem.
It counts as one request, waits its turn behind a capture under way, runs only on a click, and does not change the groups.

## The request (proposed)
- `POST <address>/chat/completions` with the system prompt, the picture as a PNG data address, and the context. No other options, since
  not every server knows them and the answers were fine without.
- The prompt is the one used for Claude, except that boxes are asked for from 0 to 1000. Claude keeps pixels, which are proven there.
- Reasoning that some local servers put before the answer (`<think>…</think>`) is removed. The answer then goes through the existing checks.
- Pictures keep the size limits used for Claude.
- One request at a time. A request may take 180 seconds instead of 60, because local models are slower and may have to load first.

| The endpoint says | The app |
|---|---|
| 401, 403 | pauses: the key was not accepted, with the server's words |
| 402 | pauses: the service wants payment or its limit is used up; the user resumes |
| 429 | pauses and continues by itself after the time the server names, otherwise after 1 minute, doubling to at most 10 |
| 404 | marks the capture failed: address or model not found |
| other errors, no connection, no answer | tries once more, then marks the capture failed, as today |

Messages from a server are shortened and shown as plain text. Texts in the window that name Claude name the translator in use instead.

## Code (proposed)
- `src/core`: the `Translator` interface and the prompt move here from `src/claude`, plus the scoring used by the test button and the script.
- `src/endpoint`: address, web requests, model list, translator. Like `src/claude`, it does not import Electron.
- `src/main`: the key file; the controller connects either translator. Checks of the Claude login run only while Claude Code is chosen.
- Settings gain `translator` (default `claude`) and `endpoint` (address, model). Old settings files keep working.

## Testing models again
Everything needed is in the repository, so that an agent without this conversation can do it:

- `tools/model-test/`: the script, the pictures with their exact texts and positions, and the page they are drawn from. All drawn for
  this project, no commercial games.
- `docs/model-testing.md`: how to run it, how groups are decided, how to add a model or a picture, how to update the list.
- `src/shared/tested-models.json`: the results with date and service. The app shows this file and the guide points to it, so they cannot disagree.

**Pictures:** about 8: the four of the trial, plus a pixel font, text on a busy background, Korean, and one without any text
**(proposed)**. Three runs each, with the app's real prompt and checks.

**Groups (proposed):**

| | Misread | Placed well | Usable answers | Typical time |
|---|---|---|---|---|
| Recommended | at most 2% | at least 85% | all | at most 15 s |
| Usable | at most 5% | any | at least 90% | any |
| Not recommended | everything else | | | |

An answer after more than 60 seconds counts as missing. The script cannot judge how well a translation reads. Whoever runs it reads the samples it
prints, and may move a model down with a written reason, never up.

**Not hammering the endpoint.** These limits are in the script itself, and the guide explains why:
- One request at a time per model, at most 4 altogether, at least 1 second between starts. The number can be lowered, not raised.
- When one request is refused as too many, all of them pause: for as long as the server says, otherwise 30 seconds, doubling each time.
- After 5 refusals in a row, or any refusal of the key or for payment, it stops.
- Before starting it shows the number of requests and asks for confirmation.
- Each answer is saved at once, so a new start only asks for what is missing.
- It is run by hand only, never by CI. The guide tells agents to ask the user before each run, as it uses their limits.

Address and key come from the environment, from a file outside the repository. The script never prints or saves the key.

## Quality
- Test-driven, against a stand-in endpoint on the same computer that also refuses, stalls, redirects and answers nonsense. Automated tests never use a real
  endpoint or key.
- By hand before a release: Nano-GPT with a real game, and one local program such as Ollama. The key store on Windows and KDE.

## Order of work
1. Shared parts, without any change for Claude users.
2. The endpoint translator against the stand-in.
3. Key, settings and switching.
4. First start and settings page.
5. Test script and guide, then one full run with the user's permission, then the model list and test button.
6. README and [2026-12-29-questglot-design.md](2026-12-29-questglot-design.md).
