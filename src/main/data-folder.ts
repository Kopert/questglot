import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { APP_NAME } from "../shared/identity.ts";

/** Portable mode: a "Questglot data" folder next to the program is used instead of the usual one. */
export function dataFolder(options: { appImage: string | undefined; program: string; usual: string }): string {
  const portable = join(dirname(options.appImage ?? options.program), `${APP_NAME} data`);
  return existsSync(portable) ? portable : options.usual;
}
