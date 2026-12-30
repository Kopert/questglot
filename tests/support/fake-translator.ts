import type { Outcome, TranslationRequest, Translator } from "../../src/claude/translator.ts";
import type { Usage } from "../../src/shared/types.ts";
import { said } from "./samples.ts";

/** Answers from a list, then with "t1", "t2"… Holds answers back while `hold` is set. */
export class FakeTranslator implements Translator {
  readonly requests: TranslationRequest[] = [];
  readonly answers: Outcome[] = [];
  atOnce = 0;
  mostAtOnce = 0;
  hold: Promise<void> | null = null;
  onRequest: (request: TranslationRequest) => Promise<void> = async () => {};

  async translate(request: TranslationRequest): Promise<Outcome> {
    this.requests.push(request);
    const n = String(this.requests.length);
    this.atOnce += 1;
    this.mostAtOnce = Math.max(this.mostAtOnce, this.atOnce);
    await this.onRequest(request);
    await this.hold;
    this.atOnce -= 1;
    return this.answers.shift() ?? { ok: true, result: said(`s${n}`, `t${n}`) };
  }
  onUsage(): void { /* not needed here */ }
  refreshUsage(): Promise<Usage | null> { return Promise.resolve(null); }
  stop(): Promise<void> { return Promise.resolve(); }
}
