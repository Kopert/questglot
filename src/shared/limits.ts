/** Starting values from the design. Everything that bounds a request to Claude lives here. */
export const LIMITS = {
  facts: 30,
  factCharacters: 2000,
  recentCaptures: 8,
  recentCharacters: 1500,
  requestTimeoutMs: 60_000,
} as const;
