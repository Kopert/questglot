import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  timeout: 30_000,
  expect: { timeout: Number(process.env["E2E_WAIT"] ?? 5000) },
  fullyParallel: true,
  workers: process.env["CI"] ? 2 : 5,
  reporter: "list",
});
