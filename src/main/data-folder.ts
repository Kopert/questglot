import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { APP_NAME } from "../shared/identity.ts";

/** Portable mode: a "Questglot data" folder next to the program is used instead of the usual one. Null when there is none. */
export function portableFolder(options: { appImage: string | undefined; program: string }): string | null {
  const folder = join(dirname(options.appImage ?? options.program), `${APP_NAME} data`);
  return existsSync(folder) ? folder : null;
}
