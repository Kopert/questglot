import { z } from "zod";
import { buildSystemPrompt } from "../core/prompt.ts";
import { parseRelativeResult } from "../core/result.ts";
import type { Outcome, TranslationRequest, Translator } from "../core/translator.ts";
import type { Failure, Usage } from "../shared/types.ts";
import { clean, send, type Answer, type Connection } from "./request.ts";

export interface EndpointOptions extends Connection {
  model: string;
  now: () => number;
  timeoutMs?: number;
  log?: (text: string) => void;
}

/** Longer than for Claude: a program on this computer may have to load the model first. */
const TIMEOUT_MS = 180_000;
const MINUTE = 60_000;
const WAITS = [1, 2, 4, 8, 10];
const STOPPED: Failure = { kind: "process", message: "The translator was stopped" };
const completion = z.object({ choices: z.tuple([z.object({ message: z.object({
  content: z.union([z.string(), z.array(z.object({ text: z.string().catch("") })).transform((parts) => parts.map((part) => part.text).join(""))]),
}) })]).rest(z.unknown()) });

export const requestBody = (model: string, { png, context }: Pick<TranslationRequest, "png" | "context">): unknown => ({
  model,
  messages: [
    { role: "system", content: buildSystemPrompt("relative") },
    { role: "user", content: [
      { type: "image_url", image_url: { url: `data:image/png;base64,${Buffer.from(png).toString("base64")}` } },
      { type: "text", text: JSON.stringify(context) },
    ] },
  ],
});

/** Thinking counts as part of the answer, so a long thought can leave no room for the rest. */
const cutOff = z.object({ choices: z.tuple([z.union([
  z.object({ finish_reason: z.literal("length") }),
  z.object({ message: z.union([z.object({ reasoning: z.string().min(1) }), z.object({ reasoning_content: z.string().min(1) })]) }),
])]).rest(z.unknown()) });
const NO_ROOM = "The model stopped before its answer was complete, often after long thinking. Redo it, or choose another model.";

/** The words of the model, or null when the answer has none. */
export const answerText = (json: unknown): string | null => completion.safeParse(json).data?.choices[0].message.content ?? null;

/** Translates with one web request per picture, one after the other. */
export class EndpointTranslator implements Translator {
  readonly #options: EndpointOptions;
  readonly #stop = new AbortController();
  #last: Promise<unknown> = Promise.resolve();
  #refusals = 0;

  constructor(options: EndpointOptions) {
    this.#options = options;
  }

  onUsage(): void { /* Every service has its own way to tell, so none is shown. */ }

  refreshUsage(): Promise<Usage | null> {
    return Promise.resolve(null);
  }

  translate(request: TranslationRequest): Promise<Outcome> {
    const next = this.#last.then(() => this.#translate(request));
    this.#last = next.catch(() => undefined);
    return next;
  }

  /** Final: nothing is sent afterwards. */
  async stop(): Promise<void> {
    this.#stop.abort();
    await this.#last;
  }

  async #translate(request: TranslationRequest): Promise<Outcome> {
    const { model, now, timeoutMs, log } = this.#options;
    if (this.#stop.signal.aborted) return { ok: false, failure: STOPPED };
    const signal = AbortSignal.any([this.#stop.signal, AbortSignal.timeout(timeoutMs ?? TIMEOUT_MS)]);
    request.onStart?.();
    let answer: Answer;
    try {
      answer = await send(this.#options, "/chat/completions", { body: requestBody(model, request), signal, now: now() });
    } catch {
      return { ok: false, failure: this.#stop.signal.aborted ? STOPPED : { kind: "timeout" } };
    }
    if (answer.kind !== "ok") return { ok: false, failure: this.#failure(answer) };
    this.#refusals = 0;
    const text = answerText(answer.json);
    const result = parseRelativeResult(text ?? "", request.original);
    if (result) return { ok: true, result };
    log?.(`The answer of ${model} could not be read: ${clean(text ?? JSON.stringify(answer.json), this.#options.key)}`);
    const isCutOff = cutOff.safeParse(answer.json).success;
    return { ok: false, failure: isCutOff ? { kind: "unavailable", message: NO_ROOM } : { kind: "malformed" } };
  }

  #failure(answer: Exclude<Answer, { kind: "ok" }>): Failure {
    const { message } = answer;
    if (answer.kind === "unreachable") return { kind: "process", message };
    const { status, retryAfterMs } = answer;
    if (status === 429) {
      const wait = retryAfterMs ?? (WAITS[Math.min(this.#refusals, WAITS.length - 1)] ?? 1) * MINUTE;
      this.#refusals += 1;
      return { kind: "limit", resetsAt: this.#options.now() + wait, message };
    }
    if (status === 401 || status === 403) return { kind: "auth", message };
    if (status === 402) return { kind: "limit", resetsAt: null, message };
    return { kind: status === 404 || (status >= 300 && status < 400) ? "unavailable" : "process", message };
  }
}
