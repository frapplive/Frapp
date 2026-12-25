import globals from "globals";
import { config } from "@repo/eslint-config/base";

// A canvas drawing: it runs in a browser and in the phone's WebView, never in
// React Native's own runtime, so DOM globals are right here.
export default [
  ...config,
  { languageOptions: { globals: globals.browser } },
  {
    files: ["scripts/**/*.cjs"],
    languageOptions: { globals: globals.node },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
];
