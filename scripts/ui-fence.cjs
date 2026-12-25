/**
 * The UI cutover's fence (epic #6440), as patterns: which files are the new
 * tree, what is fenced from them and what is open. This
 * is the one list (what no check catches is in `spec/ui/cutover.md` § The
 * fence), read by the two checks that hold it, so they cannot drift apart:
 *
 * - `new-ui-no-legacy` in `dependency-cruiser.cjs`, the direct import;
 * - `new-ui-no-legacy-reachable` in `check-dep-cruiser.mjs`, the chain.
 *
 * `scripts/dependency-cruiser.rules.test.mjs` pins each line of it.
 *
 * The new tree (`frapp/` and any route group named `(frapp)`, in apps/web and
 * apps/mobile) is built from scratch, so the flip can delete legacy whole.
 * Something it needs from behind the fence moves into the new tree, or into a
 * shared package if it is data or logic, in the PR that needs it.
 *
 * Every pattern is a regular expression's source, matched against a path
 * relative to the app (as dependency-cruiser reports it when it runs there):
 * `frapp/ui/button.tsx`, `../../packages/theme/src/tokens.ts`.
 */
const { WEB_PLUMBING_MODULES } = require("./web-plumbing-modules.cjs");

const NEW_TREE = "^(frapp/|app/.*\\(frapp\\)/)";

/**
 * The phone's routes since the flip (#6460): its route groups `(app)` and
 * `(auth)` hold only the new tree's screens, since the flip deleted every
 * legacy screen file and moved the new ones out of `(frapp)/x`. The root
 * files beside them (`_layout.tsx`, `+native-intent.tsx`, `+not-found.tsx`,
 * `index.tsx`) are the app's root, as web's `app/layout.tsx` is.
 */
const PHONE_ROUTES = "^app/\\((app|auth)\\)/";

/**
 * Tests may reach across, and only tests: a spec never ships. By filename
 * only, not the config's `NOT_SHIPPED_CODE`: that also matches `*.config.ts`
 * and anything under `test/`, `e2e/` or `__mocks__/`, and a shipped new-tree
 * file can be named either way, or import one that is.
 */
const NEW_TREE_TESTS = "\\.(spec|test|e2e-spec)\\.(ts|tsx|js|jsx|mjs)$";

/**
 * `@repo/theme` is the legacy look, fenced whole. The modules the new
 * tree's tokens live in are the only way through: `tokens.ts` (it imports
 * nothing), the stylesheet generated from it (#6444), `symbols.ts`, the
 * register of which icon draws each meaning on both apps (#7952; it imports
 * nothing either), `role-tint.ts`, a role colour as a band or a chip's
 * fill over a token surface (#8176; it imports only `tokens.ts` and
 * `@repo/color`), `ink.ts`, the two colors of words on paper (it imports
 * nothing), `paper.ts`, what a ticket and a note are cut from (it adds only
 * `ink.ts` to the same two), `crest.ts`, Frapp's own mark as one path (it imports
 * nothing), which the house drawn before the app wears over its door, and
 * `art/`, Frapp's pictures (#9088, #9139; it imports nothing from outside its
 * folder), and `phone/`'s two modules, the tokens as React Native styles and
 * the density they are built with, which only the phone and a component's
 * phone drawing may import.
 * Another module crosses only by being added here on purpose.
 */
const THEME_PACKAGE = "(^|/)packages/theme/";
const THEME_PACKAGE_OPEN =
  "(^|/)packages/theme/src/((tokens|ink|paper)\\.ts|frapp\\.css|symbols\\.ts|role-tint\\.ts|crest\\.ts|art/.+\\.ts|phone/(index|density)\\.ts)$";

/**
 * The phone's `lib/` holds plumbing a new screen must go through (the API
 * client, the auth session, the Expo Go isolation modules), so it is open but
 * for its look modules: the ones that hold or hand out the legacy theme's
 * colours, sizes and motion. Named one by one, because nothing in a path says
 * which a module is; each takes or reads the legacy token set.
 */
const PHONE_LOOK_MODULES = [
  "theme",
  "navigation-theme",
  "surfaces",
  "chapter-branding",
  "status-tone-hue",
  "onboarding/step-fade",
];

/**
 * The app's own legacy UI. On web that is all of `components/`, `lib/` (but
 * for `WEB_PLUMBING` below), `hooks/` and legacy `app/`, and the root
 * Tailwind config (it presets the legacy theme). On the phone, `components/`,
 * legacy `app/` and the look modules above. An open `lib/` module that itself
 * imports any of it is caught by the chain check.
 */
const WEB_LEGACY = "^(components|lib|hooks|app)/|^tailwind\\.config\\.";
const PHONE_LEGACY = `^(components|app)/|^lib/(${PHONE_LOOK_MODULES.join("|")})\\.`;

/**
 * Web's `lib/` is fenced whole, but for the plumbing a root must go through
 * to stand up at all, named one by one in `web-plumbing-modules.cjs` (the
 * list and its reasons are there). An open module that itself leads to
 * anything still fenced is caught by the chain check, as on the phone.
 */
const WEB_PLUMBING = `^lib/(${WEB_PLUMBING_MODULES.map((name) =>
  name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
).join("|")})\\.`;

/**
 * The fence for one workspace, or null where there is none (every workspace
 * but apps/web and apps/mobile).
 *
 * - `newTree`, less `newTreeTests`: the files that are checked.
 * - `fenced`, less every pattern in `open`: what none of them may import, or
 *   reach through a chain of imports.
 */
function uiFence(workspace) {
  if (workspace !== "apps/web" && workspace !== "apps/mobile") return null;
  const isWeb = workspace === "apps/web";
  const newTree = isWeb ? NEW_TREE : `${NEW_TREE}|${PHONE_ROUTES}`;
  return {
    newTree,
    newTreeTests: NEW_TREE_TESTS,
    fenced: `${isWeb ? WEB_LEGACY : PHONE_LEGACY}|${THEME_PACKAGE}`,
    open: [newTree, THEME_PACKAGE_OPEN, ...(isWeb ? [WEB_PLUMBING] : [])],
  };
}

module.exports = { uiFence };
