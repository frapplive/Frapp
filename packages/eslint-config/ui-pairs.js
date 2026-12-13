/**
 * The paired-screen register (#7629; Paul, 2026-12-10: web and phone UI
 * drifting apart is "absolutely unacceptable", and he picked "Block the
 * merge"). A screen both apps draw is built as one shared model, one anatomy
 * (its sizes, colours and glyphs, in `@repo/theme/tokens`), two shells and a
 * state contract both shells' specs draw every state of. Each entry here
 * names those files, and three things hold them together:
 *
 * - The contract: each app's spec draws its shell in every shared state and
 *   checks the parts, Send, the press, the glyph and the anatomy's sizes. It
 *   runs in the required test jobs.
 * - The lint rules below: inside a registered shell, a glyph the anatomy
 *   names is read from the anatomy, never picked by the shell.
 * - `scripts/ui-pairs.test.mjs` (in `npm run check:ui-rules`, part of the
 *   required `lint-and-typecheck` job): every named file exists, each shell
 *   reads the anatomy and the model, each contract spec reads the shared
 *   states, nothing in it is skipped, and the lint rules fire in every shell.
 *
 * A pull request that changes one shell alone is not blocked (Paul,
 * 2026-12-13: "No, flag it, size checks block"): a phone-only keyboard fix is
 * a real thing, and the checks above catch the drift itself. The advisory
 * `UI pairs` step names the twin in the job's summary.
 *
 * Paths are relative to the repository root. How to add a pair:
 * `.claude/skills/ui-development/SKILL.md` § Paired screens.
 */
export const UI_PAIRS = [
  {
    name: "Chat composer",
    issue: 7626,
    model: "packages/chat-core/src/composer-model.ts",
    states: "packages/chat-core/src/composer-states.ts",
    anatomy: "composerAnatomy",
    web: {
      shells: [
        "apps/web/frapp/chat/composer.tsx",
        "apps/web/frapp/ui/send-button.tsx",
      ],
      contract: "apps/web/frapp/chat/composer-files.spec.tsx",
      /** The one web file that imports the anatomy's glyphs from the icon set. */
      glyphMap: "apps/web/frapp/ui/composer-glyphs.ts",
      /** The icon set's names for the anatomy's glyphs (`COMPOSER_GLYPH`). */
      icons: ["ArrowUp", "Camera", "Check", "Mic", "Plus", "X"],
    },
    phone: {
      shells: [
        "apps/mobile/frapp/chat/composer.tsx",
        "apps/mobile/frapp/ui/send-button.tsx",
      ],
      contract: "apps/mobile/frapp/chat/composer.spec.tsx",
      /** The anatomy's glyphs as the phone's `Symbol` names them (`composerAnatomy.glyph`). */
      glyphs: ["camera", "check", "close", "mic", "plus", "send"],
    },
  },
];

const APP_DIR = { web: "apps/web/", mobile: "apps/mobile/" };

/**
 * Every registered shell of `app`, relative to the app, as its ESLint config
 * names files.
 *
 * @param {"web" | "mobile"} app
 */
export function pairedShells(app) {
  const side = app === "web" ? "web" : "phone";
  return UI_PAIRS.flatMap((pair) => pair[side].shells).map((file) =>
    file.slice(APP_DIR[app].length),
  );
}

const either = (names) => `/^(${names.join("|")})$/`;

/** Inside a registered web shell: no icon the anatomy names, imported from the icon set. */
export const pairedWebSyntax = UI_PAIRS.map((pair) => ({
  selector: `ImportDeclaration[source.value='lucide-react'] > ImportSpecifier[imported.name=${either(pair.web.icons)}]`,
  message: `${pair.name} is a registered web and phone pair (#7629, packages/eslint-config/ui-pairs.js): a glyph its anatomy names is read from the anatomy (COMPOSER_GLYPH[${pair.anatomy}.glyph.<part>] from ${pair.web.glyphMap.slice(APP_DIR.web.length)}), never imported here, so web and the phone draw the same one. A glyph the anatomy lacks goes into ${pair.anatomy}.glyph first.`,
}));

/** Inside a registered phone shell: no glyph the anatomy names, written as a literal. */
export const pairedMobileSyntax = UI_PAIRS.flatMap((pair) => {
  const message = `${pair.name} is a registered web and phone pair (#7629, packages/eslint-config/ui-pairs.js): a glyph its anatomy names is read from it (${pair.anatomy}.glyph.<part>), never written here, so the phone and web draw the same one. A glyph the anatomy lacks goes into ${pair.anatomy}.glyph first.`;
  const attribute = `JSXAttribute[name.name=/^(name|symbol|glyph)$/]`;
  const literal = `Literal[value=${either(pair.phone.glyphs)}]`;
  return [
    { selector: `${attribute} > ${literal}`, message },
    { selector: `${attribute} > JSXExpressionContainer > ${literal}`, message },
  ];
});
