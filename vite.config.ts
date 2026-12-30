import react from "@vitejs/plugin-react";
import { builtinModules } from "node:module";
import { defineConfig } from "vitest/config";

const external = ["electron", /^node:/, ...builtinModules];

// Three builds: the main process, the preload script (CommonJS, because it is sandboxed) and the window.
export default defineConfig(({ mode }) => {
  if (mode === "main") {
    return { publicDir: false, build: { outDir: "build/main", target: "node24", minify: false, license: { fileName: "licenses.md" },
      lib: { entry: "src/main/main.ts", formats: ["es"], fileName: "main" }, rollupOptions: { external } } };
  }
  if (mode === "preload") {
    return { publicDir: false, build: { outDir: "build/preload", minify: false,
      lib: { entry: "src/preload/preload.ts", formats: ["cjs"], fileName: () => "preload.cjs" }, rollupOptions: { external } } };
  }
  return { root: "src/renderer", base: "./", plugins: [react()], build: { outDir: "../../build/renderer", emptyOutDir: true, license: { fileName: "licenses.md" } },
    test: { root: ".", globalSetup: "tests/support/fake-claude.ts", include: ["src/**/*.test.ts", "tools/**/*.test.ts"] } };
});
