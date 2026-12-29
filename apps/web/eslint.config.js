import { nextJsConfig } from "@repo/eslint-config/next-js";
import {
  NEW_TREE_FILES,
  newTreeClassSelectors,
  newTreeWebSyntax,
  TEST_FILES,
  webUiSyntax,
  webUiSyntaxExcept,
  webControlsShareASizeConfig,
} from "@repo/eslint-config/ui-rules";
import betterTailwind from "eslint-plugin-better-tailwindcss";

/** @type {import("eslint").Linter.Config[]} */
export default [
  // Vendored pdf.js data copied from node_modules at build time
  // (scripts/copy-pdfjs-assets.mjs); gitignored, not our code.
  { ignores: ["public/pdfjs/**", "frapp/ui/pdf-worker.generated.mjs"] },
  ...nextJsConfig,
  {
    // Build-time config files run in Node, not the browser, so `process` is a
    // real global here. The shared Next preset targets app code, where it is not.
    files: ["*.config.js", "*.config.mjs", "*.config.ts"],
    languageOptions: {
      globals: { process: "readonly" },
    },
  },
  {
    // Loaded by next.config.js. Node ESM, not a client module.
    files: ["lib/assert-production-public-env.js"],
    languageOptions: {
      globals: { process: "readonly" },
    },
  },
  {
    files: ["components/ui/**/*.tsx"],
    rules: {
      "react/prop-types": "off",
      "react/no-unknown-property": "off",
    },
  },
  {
    // The owner's UI rulings a syntax tree can check (packages/eslint-config/ui-rules.js,
    // .claude/skills/ui-development/rulebook.md).
    files: ["**/*.{js,jsx,ts,tsx}"],
    rules: {
      "no-restricted-syntax": ["error", ...webUiSyntax],
    },
  },
  {
    // The new tree (UI cutover, #6440) draws from its own tokens only
    // (spec/ui/cutover.md § The fence): no value written where a token
    // belongs, and no class its own sheet (frapp/frapp.css, every class
    // `fr:`-prefixed) doesn't define, so a legacy token like `bg-background`
    // can't leak in either.
    files: NEW_TREE_FILES,
    plugins: { "better-tailwindcss": betterTailwind },
    settings: {
      "better-tailwindcss": {
        entryPoint: "frapp/frapp.css",
        selectors: { extends: newTreeClassSelectors },
      },
    },
    rules: {
      // The current app's `moreMenu` names its own RowMenu; the new tree's
      // rule of that name (in `newTreeWebSyntax`) names its own instead.
      "no-restricted-syntax": [
        "error",
        ...webUiSyntaxExcept(["moreMenu"]),
        ...newTreeWebSyntax,
      ],
      "better-tailwindcss/no-unknown-classes": "error",
    },
  },
  // Controls side by side share one height (#8315).
  webControlsShareASizeConfig,
  {
    // Specs use emoji as members' own content, and quote bare-variable
    // Tailwind classes as rendered markup or as what a guard rejects; every
    // other UI rule applies.
    files: TEST_FILES,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...webUiSyntaxExcept(["emoji", "tailwindBareVar"]),
      ],
      // A spec's `<a href>` is a fixture a component is handed, not a way
      // through the app. Since the flip the app's routes sit at the real
      // addresses, so the rule reads every such fixture as a page link.
      "@next/next/no-html-link-for-pages": "off",
    },
  },
];
