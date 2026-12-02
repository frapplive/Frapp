/**
 * dependency-cruiser — architectural boundary linting.
 *
 * Rules encode boundaries this codebase already states in prose but nothing
 * enforced: the API's layer direction (`.claude/skills/api-development/SKILL.md`,
 * and "Architecture pattern" in `spec/architecture/README.md`), that the API's
 * `src/modules/` holds Nest wiring only, and the monorepo's app/package
 * separation.
 *
 * ## Why this config is workspace-aware
 *
 * `apps/web` and `apps/mobile` each map `@/*` to their OWN root, so no single
 * alias table can resolve both. The only correct resolution is one depcruise
 * run per workspace with that workspace as cwd — which is what
 * `scripts/check-dep-cruiser.mjs` does. Getting this wrong is not subtle but it
 * is silent: cruising from the repo root reported **792 unresolvable-module
 * violations** that were purely the aliases failing to resolve, and `apps/web`
 * cruises completely clean once its own tsconfig is used.
 *
 * The consequence is that every path here is relative to the workspace, not the
 * repo root, and rules that only make sense for one workspace are selected by
 * `DEPCRUISE_WORKSPACE` rather than written as a root-anchored path that would
 * silently match nothing.
 *
 * ## Version constraint — read before bumping
 *
 * This package's `engines` has to be checked against the repo's Node floor
 * before any major bump — 18.x raised its floor and failed only on the runner,
 * never locally. That story, and the three places the Node version lives, are
 * in `docs/ci-cd/quality-gates.md` § "On 18.x — check `engines`
 * before bumping". Deliberately not restated here: this comment carried a copy
 * that went false the moment the repo moved to Node 24, which is the whole
 * argument for one home and a link.
 *
 * ## Rollout
 *
 * Hard gate from day one, made survivable by a committed baseline:
 * `scripts/dependency-cruiser-known-violations.json` grandfathers every violation that
 * existed when the gate landed, and any NEW violation fails.
 * See `docs/ci-cd/quality-gates.md`.
 *
 * Run: `npm run check:dep-cruiser`
 */

/**
 * Set by scripts/check-dep-cruiser.mjs, e.g. "apps/api".
 *
 * Hard failure rather than a default, because the failure mode of a default is
 * a clean run that checked almost nothing: with this unset, `isApi`,
 * `isPackage` and `isApp` are all false and the API layer rules plus both
 * boundary rules silently disappear. Someone running `npx depcruise` by hand to
 * check a layering import would get a green result and push.
 */
const WORKSPACE = process.env.DEPCRUISE_WORKSPACE;
if (!WORKSPACE) {
  throw new Error(
    "DEPCRUISE_WORKSPACE is not set. This config is workspace-scoped — run the gate via " +
      "`npm run check:dep-cruiser` (optionally `-- --workspace apps/api`) rather than calling " +
      "depcruise directly, or the workspace-specific rules silently do not apply.",
  );
}
const isApi = WORKSPACE === "apps/api";
const isPackage = WORKSPACE.startsWith("packages/");
const isApp = WORKSPACE.startsWith("apps/");
const isEslintConfigPackage = WORKSPACE === "packages/eslint-config";

/**
 * Build output and generated artifacts — never source. Anchor-agnostic, since
 * paths are workspace-relative (see above).
 *
 * `node_modules` is deliberately NOT here; it belongs in `doNotFollow` only.
 * The two options are not interchangeable and getting it wrong disarms the
 * gate silently: `exclude` drops the module *and every edge pointing at it*,
 * whereas `doNotFollow` keeps the edge and merely stops traversal. With
 * `node_modules` excluded, the graph contained no `npm-dev` dependency type at
 * all — so `not-to-dev-dep` could never fire — and **zero** cross-workspace
 * modules, because workspace packages resolve through the node_modules
 * symlinks npm creates, so `packages-not-to-apps` and `no-cross-app-imports`
 * could never fire either. Three of the rules below were structurally inert.
 */
const NOT_SOURCE = [
  "(^|/)dist/",
  "(^|/)build/",
  "(^|/)\\.next/",
  "(^|/)\\.expo/",
  "(^|/)coverage/",
  "(^|/)\\.turbo/",
  "(^|/)test-results/",
  "(^|/)playwright-report/",
  // Generated from the OpenAPI contract by openapi-typescript; its shape is the
  // generator's business, not something a boundary rule should have an opinion on.
  "(^|/)api-sdk/src/types\\.ts$",
].join("|");

/**
 * Tests and tooling config may reach for devDependencies and across layers —
 * none of it is installed in production, so `not-to-dev-dep` does not apply.
 *
 * `packages/eslint-config` is here as a whole workspace rather than by filename:
 * its `base.js` / `next.js` / `react-internal.js` are ESLint configs that do not
 * match `*.config.js`, and every dependency they have is by definition a
 * devDependency. Nothing ships them.
 */
const NOT_SHIPPED_CODE =
  "\\.(spec|test|e2e-spec)\\.(ts|tsx|js|jsx|mjs)$" +
  "|(^|/)(tests?|__tests__|__mocks__|e2e)/" +
  "|\\.config\\.(ts|js|mjs|cjs)$" +
  (isEslintConfigPackage ? "|^[^/]+\\.(js|mjs|cjs|ts)$" : "");

/**
 * apps/api layer direction: Interface → Application → Infrastructure → Domain.
 * Outer may import inner; never the reverse. One rule per illegal edge, so a
 * failure names the boundary that broke rather than "a layering rule". Also
 * here, because they are API-only: `api-domain-by-subpath` (how the domain is
 * imported) and the three `api-modules-wiring-only` forms (what may live under
 * `src/modules/`), which are about placement rather than edge direction.
 */
const apiLayerRules = [
  {
    name: "api-domain-is-innermost",
    severity: "error",
    comment:
      "domain/ holds entities, repository interfaces and business rules. It must not know " +
      "about controllers, services, or Supabase — that inversion is what makes the domain " +
      "testable and the persistence layer swappable.",
    from: { path: "^src/domain/" },
    to: { path: "^src/(interface|application|infrastructure)/" },
  },
  {
    name: "api-infrastructure-not-to-outer",
    severity: "error",
    comment:
      "infrastructure/ implements the domain's interfaces. Reaching back up into " +
      "application/ or interface/ turns an adapter into a second home for business logic.",
    from: { path: "^src/infrastructure/" },
    to: { path: "^src/(interface|application)/" },
  },
  {
    name: "api-domain-by-subpath",
    severity: "error",
    comment:
      "The domain layer is imported by its `#domain/*` subpath (declared in " +
      "apps/api/package.json \"imports\"), never by climbing. The three rules above cannot " +
      "see the difference — both spellings resolve to the same module, so every layer edge " +
      "looks identical either way, and tsc is indifferent too. This rule sees it because " +
      "dependency-cruiser tags a subpath edge `aliased-subpath-import` and a relative edge " +
      "not, which also means it covers the forms a lint rule on the specifier string misses: " +
      "dynamic import(), require(), and `import(\"...\").T` type positions. " +
      "src/domain/ importing itself is exempt — there is no subpath for an intra-domain edge. " +
      "test/ is out of scope by construction (this cruise is rooted at the workspace and the " +
      "rule is anchored to ^src/): those files reach every layer as ../src/<layer>/ and use no " +
      "subpath at all, which is its own consistent convention.",
    from: { path: "^src/", pathNot: "^src/domain/" },
    to: { path: "^src/domain/", dependencyTypesNot: ["aliased-subpath-import"] },
  },
  {
    name: "api-modules-wiring-only",
    severity: "error",
    comment:
      "modules/ is Nest wiring: `*.module.ts` files (and their `*.module.spec.ts`) that register " +
      "providers and controllers. The layer-direction rules are anchored to domain/, " +
      "infrastructure/ and application/ (api-domain-by-subpath only checks how a file spells a " +
      "domain import), so a service or repository parked under modules/ is free to import any " +
      "layer and be imported by any layer. Workers and services go in application/, " +
      "repositories in infrastructure/supabase/repositories/ behind a domain/repositories/ " +
      "interface (#3219). dependency-cruiser judges edges, not files, so the rule takes three " +
      "forms: this one sees such a file through its own imports, -target through an import of " +
      "it, and -orphan when it has neither.",
    from: { path: "^src/modules/", pathNot: "\\.module(\\.spec)?\\.ts$" },
    to: {},
  },
  {
    name: "api-modules-wiring-only-target",
    severity: "error",
    comment:
      "api-modules-wiring-only, seen from the importer: a non-module file under modules/ that " +
      "imports nothing itself, such as a constants file, but is imported.",
    from: {},
    to: { path: "^src/modules/", pathNot: "\\.module\\.ts$" },
  },
  {
    name: "api-modules-wiring-only-orphan",
    severity: "error",
    comment:
      "api-modules-wiring-only for a non-module file under modules/ with no edges at all. " +
      "Specs are orphans by nature, so `*.module.spec.ts` stays exempt.",
    from: { orphan: true, path: "^src/modules/", pathNot: "\\.module(\\.spec)?\\.ts$" },
    to: {},
  },
  {
    name: "api-application-not-to-interface",
    severity: "error",
    comment:
      "application/ is the business logic. Importing from interface/ couples it to HTTP " +
      "concerns (DTOs, guards, decorators) and makes it unusable from any other entry point.",
    from: { path: "^src/application/" },
    to: { path: "^src/interface/" },
  },
];

/**
 * Sibling app directory names, passed in by the runner (e.g. "api,landing,mobile"
 * when cruising apps/web).
 *
 * Enumerated rather than pattern-matched, and that is a correction rather than a
 * preference. The obvious spelling — "one level up, then any directory",
 * `^\.\./[^/]+/` — is wrong in a way that looks right: `[^/]+` happily matches
 * `..`, so `../../packages/hooks/x` (every shared-package import an app makes)
 * matched, and the rule reported 60+ intra-package imports as cross-app ones.
 */
const SIBLING_APPS = (process.env.DEPCRUISE_SIBLING_APPS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * Cross-workspace boundaries. Expressed against `../` because a workspace that
 * imports another one resolves outside its own cwd.
 */
const boundaryRules = [
  ...(isPackage
    ? [
        {
          name: "packages-not-to-apps",
          severity: "error",
          comment:
            "A shared package importing an app inverts the dependency graph: the package can " +
            "no longer be built or published without the app, and every other consumer " +
            "inherits that.",
          from: {},
          // packages/<x> → apps/<y> is always exactly two levels up.
          to: { path: "^\\.\\./\\.\\./apps/[^/]+/" },
        },
      ]
    : []),
  ...(isApp && SIBLING_APPS.length > 0
    ? [
        {
          name: "no-cross-app-imports",
          severity: "error",
          comment:
            "Apps share code through packages/, never directly. A direct reach across breaks " +
            "independent builds and deploys — apps/web and apps/api ship to different platforms.",
          from: {},
          to: { path: `^\\.\\./(${SIBLING_APPS.join("|")})/` },
        },
      ]
    : []),
];

/**
 * The UI cutover's fence (epic #6440). `spec/ui/cutover.md` § The fence is the
 * one statement of its scope; this is that statement as rules, and
 * `scripts/dependency-cruiser.rules.test.mjs` pins each line of it.
 *
 * The new tree (`frapp/` and any route group named `(frapp)`, in apps/web and
 * apps/mobile) is built from scratch, so the flip can delete legacy whole.
 * Something it needs from behind the fence moves into the new tree, or into a
 * shared package if it is data or logic, in the PR that needs it.
 */
const NEW_TREE = "^(frapp/|app/.*\\(frapp\\)/)";

/**
 * Tests may reach across, and only tests: a spec never ships. By filename
 * only, not `NOT_SHIPPED_CODE`: that also matches `*.config.ts` and anything
 * under `test/`, `e2e/` or `__mocks__/`, and a shipped new-tree file can be
 * named either way, or import one that is.
 */
const NEW_TREE_TESTS = "\\.(spec|test|e2e-spec)\\.(ts|tsx|js|jsx|mjs)$";

/**
 * `@repo/theme` is the legacy look, fenced whole. The two modules the new
 * tree's tokens live in are the only way through: `tokens.ts` (it imports
 * nothing) and the stylesheet generated from it. Both arrive with #6444 and
 * are named here ahead of it, so that change does not have to open the fence.
 * Another module crosses only by being added here on purpose.
 */
const THEME_PACKAGE = "(^|/)packages/theme/";
const THEME_PACKAGE_OPEN = "(^|/)packages/theme/src/(tokens\\.ts|frapp\\.css)$";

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
  "glass-paint",
  "surfaces",
  "chapter-branding",
  "activity/badge-hue",
  "tasks/status-hue",
  "onboarding/step-fade",
];

/**
 * The app's own legacy UI. On web that is all of `components/`, `lib/` (but
 * for `WEB_PLUMBING` below), `hooks/` and legacy `app/`, and the root
 * Tailwind config (it presets the legacy theme). On the phone, `components/`, legacy `app/` and the look
 * modules above. An open `lib/` module that itself imports any of it is
 * caught by the reachability rule below.
 */
const APP_LEGACY =
  WORKSPACE === "apps/web"
    ? "^(components|lib|hooks|app)/|^tailwind\\.config\\."
    : `^(components|app)/|^lib/(${PHONE_LOOK_MODULES.join("|")})\\.`;

/**
 * Web's `lib/` is fenced whole, but for the plumbing a root must go through
 * to stand up at all: the session and its token, the API client and the
 * query client, the chapter the app is showing, error and usage reporting,
 * and the caches the session provider clears when the account or the chapter
 * changes. The new tree mounts its own root from these since #6447 (until
 * then the current app's root wrapped it and handed them over in context,
 * which no import rule could see). One sign-in and one stored chapter serve
 * both apps while a tester moves between them, so there is one
 * implementation, not a copy per tree.
 *
 * Named by directory or by module, on purpose: a `lib/` module crosses only
 * by being added here. An open module that itself leads to anything still
 * fenced (a legacy component, the legacy theme, another `lib/` module) is
 * caught by the reachability rule below, as on the phone.
 */
const WEB_PLUMBING =
  "^lib/(providers|supabase|auth|stores|sentry|posthog|observability|shell-cache)/" +
  "|^lib/chat/first-chunk-wipe\\.|^lib/theme/accent-cache\\.";

/** What the new tree may import though `APP_LEGACY` names it. */
const NEW_TREE_OPEN = [
  NEW_TREE,
  THEME_PACKAGE_OPEN,
  ...(WORKSPACE === "apps/web" ? [WEB_PLUMBING] : []),
];

const newUiRules =
  WORKSPACE === "apps/web" || WORKSPACE === "apps/mobile"
    ? [
        {
          name: "new-ui-no-legacy",
          severity: "error",
          comment:
            "The new tree never imports legacy UI (spec/ui/cutover.md § The fence): the flip deletes legacy " +
            "whole, and a new screen leaning on a legacy component or the legacy theme would go " +
            "with it or keep it alive. Move what you need into the new tree, or into a shared " +
            "package if it is data or logic.",
          from: { path: NEW_TREE, pathNot: NEW_TREE_TESTS },
          to: {
            path: `${APP_LEGACY}|${THEME_PACKAGE}`,
            pathNot: NEW_TREE_OPEN,
          },
        },
        {
          // A `reachable` rule takes `path` and `pathNot` only, on both sides
          // (dependency-cruiser 18: `IReachabilityToRestrictionType`); it
          // cannot be limited to a kind of edge or to the modules it passes
          // through. So it could not name `@repo/theme` while a shared
          // package the new tree imports still read it: until #6515
          // `@repo/hooks` did (its avatar tint and default chapter colour),
          // and every new-tree import of the hooks would have failed. The
          // packages are clean now, so the chain is followed into
          // `packages/theme` too, whatever it passes through: an app module,
          // or a shared package.
          //
          // It is the one rule here whose cost grows: a search from every
          // new-tree file to every legacy file. Nothing today; the numbers
          // are in docs/ci-cd/quality-gates.md. It goes at the flip.
          name: "new-ui-no-legacy-reachable",
          severity: "error",
          comment:
            "Nothing in the app's own legacy UI or the legacy theme (`@repo/theme`, but for its " +
            "token modules) is reachable from the new tree through any chain of imports, a " +
            "shared package's included (spec/ui/cutover.md § The fence). The edge named is the " +
            "two ends of the chain: the new-tree file, and the legacy module one of its imports " +
            "leads to. The `through:` line under it (npm run check:dep-cruiser) lists the " +
            "modules on the way. The module to fix is on it, usually a lib/ helper or a shared " +
            "package's module that wraps a legacy component or reads the legacy theme: move " +
            "what the new screen needs out of it, or have it take the look from its caller.",
          from: { path: NEW_TREE, pathNot: NEW_TREE_TESTS },
          to: {
            path: `${APP_LEGACY}|${THEME_PACKAGE}`,
            pathNot: NEW_TREE_OPEN,
            reachable: true,
          },
        },
      ]
    : [];

module.exports = {
  forbidden: [
    ...newUiRules,
    {
      name: "no-circular",
      severity: "error",
      comment:
        "A cycle makes module init order load-bearing and undefined, and it defeats any " +
        "attempt to reason about a module in isolation.",
      from: {},
      to: { circular: true },
    },
    ...(isApi ? apiLayerRules : []),
    ...boundaryRules,
    {
      name: "ai-provider-sdks-only-in-adapters",
      severity: "error",
      comment:
        "A model provider's SDK is imported only by its adapter under " +
        "apps/api/src/infrastructure/ai/ (ADR-28 decision 1). Everything else goes through " +
        "the AI gateway, which is where consent, the spend caps, the citation check and the " +
        "usage record happen; a feature that calls a provider directly skips all four, and " +
        "ties itself to that provider's shapes. The rule is in every workspace's cruise, not " +
        "only the API's, so a client or a package cannot hold a provider key either. " +
        "`type-only` imports are refused too: a provider's types in a feature are the same " +
        "coupling. The path matches a resolved module under node_modules and an unresolved " +
        "specifier alike.",
      from: { pathNot: isApi ? "^src/infrastructure/ai/" : "$^" },
      to: { path: "(^|node_modules/)(@anthropic-ai/sdk|@google/genai)(/|$)" },
    },
    {
      name: "not-to-dev-dep",
      severity: "error",
      comment:
        "Shipped code must not import a devDependency: it is absent from the production " +
        "install and fails at runtime, not at build time. The exceptions are in apps/desktop, " +
        "which ships no node_modules at all. `electron`: Electron provides that module itself " +
        "at runtime, and electron-builder refuses to package an app that lists it under " +
        "dependencies. `electron-updater`: scripts/bundle.mjs compiles it into the one file " +
        "the app ships, so it is needed at build time only (#4843). And scripts/bundle.mjs " +
        "itself, which is that build step and never ships.",
      from: {
        pathNot: NOT_SHIPPED_CODE + (WORKSPACE === "apps/desktop" ? "|(^|/)scripts/bundle\\.mjs$" : ""),
      },
      to: {
        dependencyTypes: ["npm-dev"],
        dependencyTypesNot: ["type-only"],
        ...(WORKSPACE === "apps/desktop" ? { pathNot: "(^|/)node_modules/(electron|electron-updater)/" } : {}),
      },
    },
    {
      name: "no-deprecated-core",
      severity: "error",
      comment: "Deprecated Node core modules are removed in later runtimes.",
      from: {},
      to: { dependencyTypes: ["core"], path: "^(punycode|domain|sys)$" },
    },
    {
      name: "not-to-unresolvable",
      severity: "error",
      comment:
        "An import that does not resolve is a broken reference the type-checker can still " +
        "accept via a stale build artifact in dist/.",
      from: {},
      to: { couldNotResolve: true },
    },
  ],

  options: {
    // `node_modules` is followed-into no further, but its edges stay in the
    // graph — that is what makes `not-to-dev-dep` and the cross-workspace
    // rules able to fire at all. See NOT_SOURCE above.
    doNotFollow: { path: `node_modules|${NOT_SOURCE}` },
    exclude: { path: NOT_SOURCE },

    // Resolve TypeScript before it is compiled, so the graph reflects source
    // rather than whatever happens to be sitting in dist/.
    tsPreCompilationDeps: true,

    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      extensions: [".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".d.ts"],
      mainFields: ["module", "main", "types", "typings"],
    },

    cache: false,
  },
};
