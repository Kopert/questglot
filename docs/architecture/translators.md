# Translators

Both ways to translate implement `Translator` (`src/core/translator.ts`): a picture and context in, a checked result or a `Failure` out. One is in use
for the whole app; what was entered for the other is kept. The controller connects it, and holds captures back while there is none.

They share the prompt, except for the boxes: Claude gives pixels, endpoints a scale from 0 to 1000, which most other models handle much better. Pictures
larger than Claude reads unscaled are made smaller for both (`src/core/image-size.ts`).

## Checking an answer

`src/core/result.ts`. The texts have to be right; anything else that is wrong falls back to nothing, so a small slip does not cost a translation.

- Thoughts before the answer (`</think>`) and text around the JSON are ignored.
- Boxes are clipped to the picture and scaled back to the capture. Without a usable box, a text is only listed.
- For endpoints, a value above 1050 means that the model used some other scale, so all boxes of that answer are dropped.
- An answer without texts is valid: "No text found".

## Claude Code

`src/claude`. One process stays open and exchanges JSON lines. `/clear` goes before every picture; if that fails, or no answer comes within
60 seconds, the process is replaced.

- It runs without tools, MCP servers, settings, or saved sessions, in an empty folder, with low effort. The model is Haiku unless changed.
- **The account is always the chosen one:** the app's own folder, another folder, or the computer's own login. All variables that begin with
  `ANTHROPIC` or `CLAUDE` are removed for this process, except `CLAUDE_CODE_GIT_BASH_PATH`, because many can switch the account or provider.
  Variables that point into the AppImage are cleaned too.
- `claude auth status` tells who is logged in. It is asked at the start, after changes, and when the window gets the focus. If the account is not
  the confirmed one, the queue pauses until the user agrees. An account that appears after "Log in" counts as chosen.
- **Usage** arrives with some answers. "Refresh" sends `/usage`, which used no tokens when it was checked. Anything unfamiliar is shown as unknown.
- On Windows, npm's `claude.cmd` is never run. The `claude.exe` in its package is used, which avoids the quoting rules of `cmd.exe`.

## Endpoints

`src/endpoint`. One plain web request per picture to `<address>/chat/completions`, one at a time, with up to 180 seconds, because a local program may
have to load its model. No options such as temperature are sent, since not every server knows them.

| The endpoint says | The app |
|---|---|
| 401, 403 | pauses: the key was not accepted |
| 402 | pauses until the user resumes |
| 429 | pauses for as long as the server says, otherwise 1, 2, 4, 8, then 10 minutes |
| 404, or a redirect | fails the capture without another try. Redirects are never followed. |
| an answer that was cut off, often by long thinking | fails the capture without another try, and says so |
| anything else, or no connection | tries once more, then fails the capture |

- **Address** (`address.ts`): accepted the way people paste it. `http://` is allowed; with a key and outside the local network, the app warns.
- **Models** (`models.ts`): asked for when the list is opened, never on a timer. Those known not to read pictures are left out. Results of
  [tested models](../model-testing.md) put them in groups. `/v1` is tried when nothing answers without it.
- **Test this model** sends one built-in picture through the translator in use and waits its turn. It changes nothing.
- Messages of a server are shortened, and the key in them is masked.

### The key

`src/main/key-file.ts`. It belongs to one server (its origin): another server in the address removes it. It is encrypted with the key store of Windows or
the Linux desktop. Without one, and in portable mode, it is plain text in a file only the user can read, and Settings says so. A key that cannot
be decrypted is `lost`, and the app asks for it again. The key store is only opened while an endpoint is in use, because it may ask for a password.
