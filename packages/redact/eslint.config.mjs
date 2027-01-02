import globals from "globals";
import { config } from "@repo/eslint-config/base";

// Draws on canvases in a browser or a WebView, so DOM globals are right here.
export default [
  ...config,
  { languageOptions: { globals: globals.browser } },
  {
    files: ["scripts/**/*.cjs"],
    languageOptions: { globals: globals.node },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
];
