import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { ActionReply } from "../shared/state.ts";
import type { Action } from "../shared/types.ts";

const ACTIONS: readonly Action[] = ["capture", "previous", "next", "view"];

/** Compares without revealing through timing how much of a guess was right. */
function same(a: string, b: string): boolean {
  const hash = (text: string): Buffer => createHash("sha256").update(text).digest();
  return timingSafeEqual(hash(a), hash(b));
}

function answer(response: ServerResponse, status: number, body: object): void {
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", connection: "close" });
  response.end(JSON.stringify(body));
}

/** Runs actions for requests from this computer that know the secret, such as from a Stream Deck. */
export class UrlServer {
  readonly #run: (action: Action) => Promise<ActionReply>;
  #server: { http: Server; port: number; secret: string } | null = null;
  #last: Promise<unknown> = Promise.resolve();

  constructor(run: (action: Action) => Promise<ActionReply>) {
    this.#run = run;
  }

  start(port: number, secret: string): Promise<void> {
    return this.#inTurn(() => this.#start(port, secret));
  }

  stop(): Promise<void> {
    return this.#inTurn(() => this.#stop());
  }

  /** One after another, so the last request is what counts. */
  #inTurn(work: () => Promise<void>): Promise<void> {
    const next = this.#last.then(work);
    this.#last = next.catch(() => undefined);
    return next;
  }

  async #start(port: number, secret: string): Promise<void> {
    if (this.#server?.port === port && this.#server.secret === secret) return; // A restart would cut off requests in progress.
    await this.#stop();
    const server = createServer((request, response) => {
      this.#handle(request, response, port, secret).catch(() => { answer(response, 500, { ok: false }); });
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", (error: NodeJS.ErrnoException) => {
        reject(error.code === "EADDRINUSE" ? new Error(`Port ${String(port)} is already in use`) : error);
      });
      server.listen(port, "127.0.0.1", resolve);
    });
    this.#server = { http: server, port, secret };
  }

  async #stop(): Promise<void> {
    const server = this.#server?.http;
    this.#server = null;
    if (!server) return;
    await new Promise<void>((resolve) => {
      server.close(() => { resolve(); });
      server.closeAllConnections();
    });
  }

  async #handle(request: IncomingMessage, response: ServerResponse, port: number, secret: string): Promise<void> {
    // A website can point its own name at 127.0.0.1, but the browser then still sends that name.
    if (request.headers.host !== `127.0.0.1:${String(port)}` && request.headers.host !== `localhost:${String(port)}`) {
      answer(response, 403, { ok: false });
      return;
    }
    const [, given = "", name = "", ...rest] = (request.url ?? "").split("/");
    const action = ACTIONS.find((known) => known === name);
    if (!same(given, secret) || !action || rest.length > 0) {
      answer(response, 404, { ok: false });
      return;
    }
    if (request.method !== "GET") {
      answer(response, 405, { ok: false });
      return;
    }
    const reply = await this.#run(action);
    answer(response, reply.ok ? 200 : 409, reply);
  }
}
