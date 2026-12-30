# Testing models

Questglot can translate with any model behind an OpenAI-compatible endpoint, and these models differ a lot in how well they read a
picture. This test measures that, so that the app can put good models first. The results are in
[tested-models.json](../src/shared/tested-models.json), which the app shows. This guide is enough to repeat the test, also for an agent
that knows nothing else about it.

## Before a run
- **Ask the owner of the account before every run,** and tell them the number of requests. Even where requests cost nothing, they use up
  the owner's limits. An agent never decides this alone, and no automatic check may ever start a run.
- **Keep the key outside the repository,** in a file that only you can read:

      mkdir -p ~/.config/questglot-test
      (umask 077; printf 'ENDPOINT_URL=https://example.com/v1\nENDPOINT_KEY=\n' > ~/.config/questglot-test/endpoint.env)

  Then fill it in with an editor. Never print the file, and never paste the key into a chat, a command or a commit.

## Running it

    npm run test-models -- --env ~/.config/questglot-test/endpoint.env --models maker/one,maker/two

| Option | Meaning |
|---|---|
| `--runs 3` | How often each model gets each picture. Use 3 for results that go into the list. |
| `--pictures title,empty` | Only these pictures, for a quick try |
| `--at-once 4` | Requests at the same time. It can be lowered, not raised. |
| `--answers <folder>` | Where the answers are kept, otherwise `tools/model-test/answers`, which Git ignores |
| `--yes` | Does not ask before it starts. Only after the owner has agreed to the number shown. |

Without `--yes`, it shows the number of requests and waits for a "yes". Without a terminal it then stops and sends nothing, so an agent
can use this to learn the number. A model needs 8 requests per run, 24 in all.

Every answer is saved at once. When a run stops, start the same command later: it asks only for what is missing. Answers are asked for
again when the picture, the prompt or the address have changed. To repeat failed answers, for example after a disturbance at the
service, delete their files.

## Do not strain the endpoint
On 2026-12-30, 40 requests at once were partly refused by a service as too many. A test like that annoys the service, can get an
account blocked, and gives wrong results. So these limits are in the script (`tools/model-test/pace.ts`) and are not to be raised:

- One request at a time per model, at most 4 altogether, and at least 1 second between two starts.
- After a refusal for too many requests, everything waits: as long as the service says, otherwise 30 seconds, doubling each time.
- After 5 such refusals in a row, the run stops. Wait some hours, then go on with `--at-once 1`.
- It stops at once when the key, the address or a model is not accepted, when the service wants payment, or when there is no connection.

Do not start it twice at the same time, and do not use the same account for anything else meanwhile.

## What is measured
The test uses the prompt, the request and the checks of the app itself. It compares the answers with what is written in the pictures:

- **Misread:** the part of all characters that is wrong or missing. Spaces, quotation marks, and wide or narrow forms do not count.
  Text found in the picture without any text counts as wrong.
- **Placed:** the part of all texts whose box is right: every edge is off by at most 4.5% of the picture's size.
  A paragraph given as one block per line counts as read but not as placed.
- **Answered:** the part of the requests with an answer that the app can use. More than 60 seconds counts as no answer.
- **Seconds:** the typical time (median) of an answer.

| Group | Misread | Placed | Answered | Seconds |
|---|---|---|---|---|
| Recommended | at most 2% | at least 85% | all | at most 15 |
| Usable | at most 5% | any | at least 90% | any |
| Not recommended | everything else | | | |

**What the numbers do not say:** how good the translation is, how a model does with real games, whose pictures are harder, and how fast a
service is at another time of day. Small differences between two models are chance.

## Updating the list
1. Read the samples that the run prints. Look for sentences that say something else than the original, text left untranslated, and wrong
   names or speakers. Whoever reads them may move a model to a worse group, with the reason in `note`, but never to a better one.
2. Put the printed lines into `models` in [tested-models.json](../src/shared/tested-models.json). Write `note` as a short sentence for users
   without a full stop, such as "Slow at times", or leave it `null`.
3. Set `date` and `service`, such as `"2026-12-30"` and `"Nano-GPT"`. They apply to the whole list, so results from another day or service
   replace the list and are not mixed into it.
4. Run `npm run check` and `npm test`.

A name in the list also fits the same model with another maker's prefix, but not variants such as `:thinking`.

## Adding a picture
The pictures are drawn by `tools/model-test/draw.ts`, which also writes down each text and its place. Add a drawing there and run

    node tools/model-test/draw.ts /usr/bin/chromium

It needs Chromium and the Noto CJK fonts. Look at the picture afterwards. Use only texts and drawings made up for this project, never
pictures of real games, because the repository is public. Other fonts or another Chromium change the existing pictures a little, so
restore those with Git if they were not meant to change. New or changed pictures make old results incomparable: test all models again.
