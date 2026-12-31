import { defineConfig } from "@playwright/test";

// How long a check or a click may wait. Set E2E_WAIT lower while tests are expected to fail.
const wait = Number(process.env["E2E_WAIT"] ?? 5000);

export default defineConfig({
  testDir: "tests/e2e",
  ...(process.env["CI"] ? { globalSetup: "./tests/e2e/warm-up.ts" } : {}),
  outputDir: "test-results",
  timeout: 30_000,
  expect: { timeout: wait },
  use: { actionTimeout: wait },
  fullyParallel: true,
  workers: process.env["CI"] ? 2 : 5,
  reporter: "list",
});
