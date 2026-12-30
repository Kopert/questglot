export interface Address {
  address: string;
  origin: string;
  host: string;
  /** Others on the way can read what is sent. */
  isOpen: boolean;
}

function isLocal(hostname: string): boolean {
  const name = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (name.includes(":")) return name === "::1" || /^f[cd][\da-f]{2}:/.test(name);
  if (/^\d+\.\d+\.\d+\.\d+$/.test(name)) return /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(name);
  return name.endsWith(".local") || !name.includes(".");
}

/** Reads an address the way people paste it, or gives null. */
export function readAddress(text: string): Address | null {
  const typed = text.trim();
  if (typed === "") return null;
  const hasScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(typed);
  let url: URL;
  try {
    url = new URL(hasScheme ? typed : `http://${typed}`);
    if (!hasScheme && !isLocal(url.hostname)) url = new URL(`https://${typed}`);
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(url.protocol) || url.hostname === "" || url.username !== "" || url.password !== "") return null;
  const path = url.pathname.replace(/\/+$/, "").replace(/\/chat\/completions$/, "").replace(/\/+$/, "");
  return { address: url.origin + path, origin: url.origin, host: url.host, isOpen: url.protocol === "http:" && !isLocal(url.hostname) };
}

/** Whether a text can be a key, which is sent in a header. */
export const isKey = (text: string): boolean => /^[!-~]{1,2000}$/.test(text);
