import { nextJsConfig } from "@repo/eslint-config/next-js";
import {
  GLASS_PRIMITIVE_FILES,
  MENU_HOME_FILES,
  NEW_TREE_FILES,
  SYMBOL_HOME_FILES,
  newTreeClassSelectors,
  newTreeWebSyntax,
  newTreeWebSyntaxExcept,
  TEST_FILES,
  webUiSyntax,
  webUiSyntaxExcept,
} from "@repo/eslint-config/ui-rules";
import { pairedConfigs } from "@repo/eslint-config/ui-pairs";
import betterTailwind from "eslint-plugin-better-tailwindcss";

/** @type {import("eslint").Linter.Config[]} */
export default [
  // Vendored pdf.js data copied from node_modules at build time
  // (scripts/copy-pdfjs-assets.mjs); gitignored, not our code.
  { ignores: ["public/pdfjs/**"] },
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
    // Loaded by next.config.js in Node and by the switch in the browser: the
    // cookie helpers touch `document` only when they're called there.
    files: ["frapp/preview.js"],
    languageOptions: {
      globals: { document: "readonly", window: "readonly" },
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
  {
    // Glass is drawn by one primitive (frapp/ui/glass.tsx), so it alone may
    // name the `chrome-glass` tokens; every other new-tree rule still holds
    // there. A later object replaces the rule's options, so this carries the
    // whole list minus that one rule.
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
    // The new tree's one action menu draws its own ⋯ (MoreMenu), as the
    // current app's row-menu.tsx does below.
    files: MENU_HOME_FILES,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...webUiSyntaxExcept(["moreMenu"]),
        ...newTreeWebSyntaxExcept(["moreMenu"]),
      ],
    },
  },
  {
    // The symbol map and the composer's glyph map are the new tree's only
    // imports of the icon set; every other new-tree rule still holds.
    files: SYMBOL_HOME_FILES,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...webUiSyntaxExcept(["moreMenu"]),
        ...newTreeWebSyntaxExcept(["iconSet"]),
      ],
    },
  },
  // A registered web and phone pair's shells (#7629, ui-pairs.js) read each
  // glyph their anatomy names from it; every new-tree rule still holds.
  // `scripts/ui-pairs.test.mjs` proves this reaches every registered shell.
  ...pairedConfigs("web", [
    ...webUiSyntaxExcept(["moreMenu"]),
    ...newTreeWebSyntax,
  ]),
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
    },
  },
  // New-tree files that predate one of #6685's rules, held back because an
  // open PR was rewriting them; #6911 moves each onto its token and removes
  // it here. Every other rule still applies. This list only shrinks.
  ...Object.entries(
    groupByFile({
      // #6911 (after #6907): the face's fallback wait.
      numberProp: ["frapp/ui/face.tsx"],
      // #6911 (after #6908, #6901): a field's glyphs and target, the date
      // field's day cell.
      sizeStep: ["frapp/ui/field.tsx", "frapp/ui/date-field.tsx"],
    }),
  ).map(([file, except]) => ({
    files: [file],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...webUiSyntaxExcept(["moreMenu"]),
        ...newTreeWebSyntaxExcept(except),
      ],
    },
  })),
  // Files that predate a rule, grandfathered from that rule alone until the
  // issue beside them lands; every other UI rule still applies. This list only
  // shrinks: never add a file to pass lint.
  ...Object.entries(
    groupByFile({
      // Not grandfathered: the emoji picker's own data is members' content.
      emoji: ["lib/chat/drawable-emoji.ts"],
      // Not grandfathered: the home of the one action menu (RowMenu,
      // ActionMenuButton) draws its own ⋯ and context menu.
      moreMenu: [
        "components/shared/row-menu.tsx",
        // Not a list of actions: the header's ⋯ is one popover whose content
        // swaps to Search, Pinned, Saved and Notifications panels in place.
        "components/chat/channel-menu.tsx",
        // The rail row's right-click menu holds a Notifications submenu of
        // radio levels, and the owner took the row's own controls away
        // (2026-11-06), so it has no ⋯ for RowMenu to draw.
        "components/chat/channel-row-menu.tsx",
        // The chat message exception, as on the phone: this ⋯ is one button
        // of the message's hover action bar, beside its quick reactions,
        // Reply and Start thread, styled and non-modal like the emoji picker
        // beside it; its menu holds Save, Remind me and Flag as submenus and
        // rows (#6637), which RowMenu's flat entries cannot draw.
        "components/chat/message-item.tsx",
      ],
      // #5682: native date and time inputs onto DateField / TimeField.
      nativeDateTime: [
        "components/meetings/minutes-details-dialog.tsx",
        "components/meetings/minutes-page.tsx",
      ],
    }),
  ).map(([file, except]) => ({
    files: [file],
    rules: {
      "no-restricted-syntax": ["error", ...webUiSyntaxExcept(except)],
    },
  })),
];

/**
 * `{ rule: [files] }` to `{ file: [rules] }`, so a file grandfathered from two
 * rules gets one config object (a second would replace the first's options).
 *
 * @param {Record<string, string[]>} byRule
 * @returns {Record<string, string[]>}
 */
function groupByFile(byRule) {
  /** @type {Record<string, string[]>} */
  const byFile = {};
  for (const [rule, files] of Object.entries(byRule)) {
    for (const file of files) (byFile[file] ??= []).push(rule);
  }
  return byFile;
}
