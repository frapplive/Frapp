// `apps/mobile` imports `signet.ts` (and through it `motion.ts`), and React
// Native has no DOM. `getSignetCssVars()` returns custom properties as a plain
// object for that reason; the preset is what keeps a future edit from quietly
// reaching for `document.documentElement`.
import { isomorphicConfig } from "@repo/eslint-config/isomorphic";
import {
  mobileUiSyntaxExcept,
  newTreeMobileSyntax,
} from "@repo/eslint-config/ui-rules";

export default [
  ...isomorphicConfig,
  {
    // The phone's styles, under the rules every phone screen has: a value is
    // the tokens', never written here.
    files: ["src/phone/*.ts"],
    ignores: ["**/*.spec.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...mobileUiSyntaxExcept([]),
        ...newTreeMobileSyntax,
      ],
    },
  },
];
