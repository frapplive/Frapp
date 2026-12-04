// The console is one Node process: no DOM, and nothing from the member apps.
import { isomorphicConfig } from "@repo/eslint-config/isomorphic";

export default [
  ...isomorphicConfig,
  { ignores: ["dist/**"] },
  // The build script is plain JavaScript run by Node, with no types to tell the linter what Node provides.
  { files: ["scripts/**/*.mjs"], languageOptions: { globals: { process: "readonly", console: "readonly" } } },
];
