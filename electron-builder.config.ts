import type { Configuration } from "electron-builder";
import { APP_ID, APP_NAME } from "./src/shared/identity.ts";

const config: Configuration = {
  appId: APP_ID,
  productName: APP_NAME,
  directories: { buildResources: "assets", output: "dist" },
  // Vite already puts every library into the build.
  files: ["build/{main,preload,renderer}/**/*", "assets/icon.png", "tools/model-test/pictures/small.*", "package.json", "!node_modules/**/*"],
  extraFiles: [{ from: "LICENSE", to: "LICENSE.questglot.txt" }],
  electronLanguages: ["en-US"],
  // Packages are only attached to releases; the app does not update itself.
  publish: null,
  linux: { target: ["AppImage"], category: "Utility", executableName: "questglot", artifactName: "${productName}-${version}.${ext}" },
  win: { target: ["nsis", "zip"], artifactName: "${productName}-${version}-windows.${ext}" },
  nsis: { oneClick: false, perMachine: false, include: "assets/installer.nsh", allowToChangeInstallationDirectory: true, artifactName: "${productName}-${version}-setup.${ext}" },
};
export default config;
