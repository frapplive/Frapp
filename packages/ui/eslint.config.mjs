import { config as reactInternalConfig } from "@repo/eslint-config/react-internal";
import { phoneOwnViewConfig } from "@repo/eslint-config/phone-own-view";
import {
  GLASS_PRIMITIVE_FILES,
  mobileUiSyntaxExcept,
  newTreeClassSelectors,
  newTreeMobileSyntax,
  newTreeWebSyntax,
  newTreeWebSyntaxExcept,
  oldThreadCalls,
  webUiSyntaxExcept,
} from "@repo/eslint-config/ui-rules";
import betterTailwind from "eslint-plugin-better-tailwindcss";

/**
 * Each drawing keeps the rules it had in its own app's new tree
 * (`spec/ui/cutover.md` § The fence).
 *
 * @type {import("eslint").Linter.Config[]}
 */
export default [
  ...reactInternalConfig,
  phoneOwnViewConfig,
  {
    // A gesture's helpers sit in plain files too (`drag-list.model.ts`). First,
    // so each drawing's own rules below replace it.
    files: ["src/**/*.{ts,tsx}"],
    rules: { "no-restricted-syntax": ["error", ...oldThreadCalls] },
  },
  {
    files: ["src/**/*.web.tsx"],
    plugins: { "better-tailwindcss": betterTailwind },
    settings: {
      "better-tailwindcss": {
        entryPoint: "../../apps/web/frapp/frapp.css",
        selectors: { extends: newTreeClassSelectors },
      },
    },
    rules: {
      "no-restricted-syntax": [
        "error",
        ...webUiSyntaxExcept(["moreMenu"]),
        ...newTreeWebSyntax,
      ],
      // A look's own classes come from its generated CSS.
      "better-tailwindcss/no-unknown-classes": ["error", { ignore: ["^ui-"] }],
    },
  },
  {
    // The menu's own ⋯.
    files: ["src/menu/menu.web.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...webUiSyntaxExcept(["moreMenu"]),
        ...newTreeWebSyntaxExcept(["moreMenu"]),
      ],
    },
  },
  {
    // The one part that may name the `chrome-glass` tokens.
    files: GLASS_PRIMITIVE_FILES,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...webUiSyntaxExcept(["moreMenu"]),
        ...newTreeWebSyntaxExcept(["glassOnly"]),
      ],
    },
  },
  {
    // The shared link and router: Next's own, wrapped.
    files: ["src/page-move/page-move.web.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...webUiSyntaxExcept(["moreMenu"]),
        ...newTreeWebSyntaxExcept(["pageMove"]),
      ],
    },
  },
  {
    // A look needs none of this: its types take a token's name and no value.
    files: ["src/**/*.phone.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...mobileUiSyntaxExcept([]),
        ...newTreeMobileSyntax,
      ],
    },
  },
];
