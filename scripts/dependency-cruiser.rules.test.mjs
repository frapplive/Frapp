import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The `api-modules-wiring-only` rules (#3219) have nothing to fire on in the
// real tree, which holds only module files under `apps/api/src/modules/`, so
// `check:dep-cruiser` stays green whether or not they exist. This cruises a
// throwaway tree with the real config, the way `check-dep-cruiser.mjs` does,
// and pins each of the three forms to the file it exists to catch.
//
// It needs the installed dependency-cruiser, so it runs in CI's
// `lint-and-typecheck` job (`npm run check:dep-cruiser:rules`), not with the
// dependency-free `scripts/ci/__tests__` suite.

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const CONFIG_PATH = path.join(REPO_ROOT, "scripts/dependency-cruiser.cjs");
const DEPCRUISE_BIN = path.join(
  REPO_ROOT,
  "node_modules/dependency-cruiser/bin/dependency-cruiser.mjs",
);
const { fenceChainViolations, FENCE_CHAIN_RULE } =
  await import("./check-dep-cruiser.mjs");
const { uiFence } = createRequire(import.meta.url)("./ui-fence.cjs");

const FIXTURE = {
  // Wiring: imports a constants file beside it and a service. Allowed itself;
  // the constants file it imports is the -target violation.
  "src/modules/a/a.module.ts":
    "import { X } from './a.consts';\nimport { Y } from './a.module.helpers';\n" +
    "import { S } from '../../application/a.service';\nexport const M = [X, Y, S];\n",
  "src/modules/a/a.consts.ts": "export const X = 1;\n",
  // Named like a module but is not one: the exemption is anchored to the
  // `.module.ts` suffix, so this is a -target violation too.
  "src/modules/a/a.module.helpers.ts": "export const Y = 2;\n",
  // The same lookalike with imports of its own and no importer pins the base
  // rule's anchor; one with no edges at all pins -orphan's.
  "src/modules/b/b.module.helpers.ts":
    "import { S } from '../../application/a.service';\nexport const B = S;\n",
  "src/modules/b/b.module.stray.ts": "export const W = 1;\n",
  // Code under modules/ with imports of its own: the base rule.
  "src/modules/a/a.helper.ts":
    "import { S } from '../../application/a.service';\nexport const H = S;\n",
  // Code under modules/ with no edges at all: -orphan.
  "src/modules/a/z.orphan.ts": "export const Z = 1;\n",
  // A module spec is an orphan by nature and stays exempt.
  "src/modules/a/a.module.spec.ts": "export const SPEC = 1;\n",
  "src/application/a.service.ts": "export const S = 1;\n",
  // #4306: a provider SDK outside the adapters, as a value import, a type
  // import and a subpath. The adapter and its spec, importing the same, pass.
  "src/application/ask.service.ts":
    "import Anthropic from '@anthropic-ai/sdk';\nexport const A = Anthropic;\n",
  "src/interface/ask.dto.ts":
    "import type { Message } from '@anthropic-ai/sdk/resources/messages';\n" +
    "export type M = Message;\n",
  "src/domain/embed.ts":
    "import { GoogleGenAI } from '@google/genai';\nexport const G = GoogleGenAI;\n",
  "src/infrastructure/ai/anthropic-language-model.ts":
    "import Anthropic from '@anthropic-ai/sdk';\nexport const A = Anthropic;\n",
  "src/infrastructure/ai/anthropic-language-model.spec.ts":
    "import Anthropic from '@anthropic-ai/sdk';\nexport const A = Anthropic;\n",
  "src/infrastructure/ai/google-language-model.ts":
    "import { GoogleGenAI } from '@google/genai';\nexport const G = GoogleGenAI;\n",
};

/** dependency-cruiser's report on `target`, cruised from `cwd` as one workspace. */
function cruise(cwd, workspace, target = "src", more = []) {
  let stdout;
  try {
    stdout = execFileSync(
      process.execPath,
      [
        DEPCRUISE_BIN,
        target,
        "--config",
        CONFIG_PATH,
        ...more,
        "--output-type",
        "json",
      ],
      {
        cwd,
        encoding: "utf8",
        env: {
          ...process.env,
          DEPCRUISE_WORKSPACE: workspace,
          DEPCRUISE_SIBLING_APPS: "",
        },
      },
    );
  } catch (error) {
    // depcruise exits non-zero on violations; the report is still on stdout.
    stdout = error.stdout;
  }
  // No JSON means depcruise failed before reporting (a config that throws on
  // load, a missing binary); say so rather than fail inside JSON.parse.
  if (!stdout?.trim().startsWith("{")) {
    throw new Error(`depcruise produced no report:\n${stdout ?? ""}`);
  }
  return JSON.parse(stdout);
}

/** The violations of the rules whose names start with `prefix`, one line each. */
const hitsOf = (report, prefix) =>
  report.summary.violations
    .filter((v) => v.rule.name.startsWith(prefix))
    .map((v) => `${v.rule.name}: ${v.from} -> ${v.to}`)
    .sort();

function cruiseFixture(rulePrefix = "api-modules-wiring-only") {
  const dir = mkdtempSync(path.join(tmpdir(), "depcruise-modules-"));
  try {
    writeTree(dir, FIXTURE);
    return hitsOf(cruise(dir, "apps/api"), rulePrefix);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("each api-modules-wiring-only form fires on its file, and only there", () => {
  assert.deepEqual(cruiseFixture(), [
    "api-modules-wiring-only-orphan: src/modules/a/z.orphan.ts -> src/modules/a/z.orphan.ts",
    "api-modules-wiring-only-orphan: src/modules/b/b.module.stray.ts -> src/modules/b/b.module.stray.ts",
    "api-modules-wiring-only-target: src/modules/a/a.module.ts -> src/modules/a/a.consts.ts",
    "api-modules-wiring-only-target: src/modules/a/a.module.ts -> src/modules/a/a.module.helpers.ts",
    "api-modules-wiring-only: src/modules/a/a.helper.ts -> src/application/a.service.ts",
    "api-modules-wiring-only: src/modules/b/b.module.helpers.ts -> src/application/a.service.ts",
  ]);
});

// The real tree has no provider SDK import outside the adapters, so
// `check:dep-cruiser` is green with or without this rule too.
test("ai-provider-sdks-only-in-adapters fires outside the adapters, and only there", () => {
  assert.deepEqual(cruiseFixture("ai-provider-sdks-only-in-adapters"), [
    "ai-provider-sdks-only-in-adapters: src/application/ask.service.ts -> @anthropic-ai/sdk",
    "ai-provider-sdks-only-in-adapters: src/domain/embed.ts -> @google/genai",
    "ai-provider-sdks-only-in-adapters: src/interface/ask.dto.ts -> @anthropic-ai/sdk/resources/messages",
  ]);
});

// The UI cutover's fence (`spec/ui/cutover.md` § The fence): the new tree
// imports no legacy UI, directly or through a chain. The real tree's new code
// imports none, so the gate is green with or without the rules; this pins each
// line of the fence's scope on a probe in each app.
//
// The probe is laid out as the repo is (`apps/<app>` beside `packages/`, with
// `node_modules/@repo/*` linked to the packages as npm workspaces link them)
// and cruised as `check-dep-cruiser.mjs` cruises an app: from the app, with
// its tsconfig. So `@repo/theme/signet` resolves through the package's
// `exports` to `../../packages/theme/src/signet.ts`, and `@/components/button`
// through the tsconfig's `paths`, the two forms real new-tree code uses.
//
// The direct import is a dependency-cruiser rule. The chain is
// `check-dep-cruiser.mjs`'s own pass over the same cruise's graph (#6516),
// run here on the probe's report as the gate runs it on an app's: one line
// per import that crosses the fence, written as the whole chain to it.

function writeTree(root, files) {
  for (const [file, body] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), body);
  }
}

function linkPackage(root, name, target) {
  mkdirSync(path.join(root, "node_modules/@repo"), { recursive: true });
  symlinkSync(target, path.join(root, "node_modules/@repo", name), "dir");
}

function cruiseFence(workspace, root) {
  const report = cruise(path.join(root, "apps/app"), workspace, ".", [
    "--ts-config",
    "tsconfig.json",
  ]);
  return {
    "new-ui-no-legacy": report.summary.violations
      .filter((v) => v.rule.name === "new-ui-no-legacy")
      .map((v) => `${v.from} -> ${v.to}`)
      .sort(),
    [FENCE_CHAIN_RULE]: fenceChainViolations(report.modules, uiFence(workspace))
      .map((v) => v.via.join(" -> "))
      .sort(),
  };
}

const TS = (body) => `${body}\n`;

/** A stand-in for `packages/theme`: the same `exports` shape, one line per module. */
const THEME_PACKAGE = {
  "packages/theme/package.json": JSON.stringify({
    name: "@repo/theme",
    type: "module",
    exports: {
      "./tailwind": "./src/tailwind.config.ts",
      "./signet": "./src/signet.ts",
      "./nav-glyphs": "./src/nav-glyphs.ts",
      "./tokens": "./src/tokens.ts",
      "./frapp.css": "./src/frapp.css",
    },
  }),
  "packages/theme/src/tailwind.config.ts": TS("export default {};"),
  "packages/theme/src/signet.ts": TS("export const SG = 1;"),
  "packages/theme/src/nav-glyphs.ts": TS("export const NG = 1;"),
  "packages/theme/src/tokens.ts": TS("export const TK = 1;"),
  "packages/theme/src/frapp.css": ":root { --fr-x: 0; }\n",
};

/**
 * A shared package with one module that reads the legacy theme, as
 * `@repo/hooks`' avatar tint did until #6515, and two that don't: one that
 * reads nothing, and one that reads the new tree's own tokens.
 */
const HOOKS_PACKAGE = {
  "packages/hooks/package.json": JSON.stringify({
    name: "@repo/hooks",
    type: "module",
    exports: {
      ".": "./src/index.ts",
      "./names": "./src/names.ts",
      "./sized": "./src/sized.ts",
    },
  }),
  "packages/hooks/src/index.ts": TS("export * from './avatar';"),
  "packages/hooks/src/avatar.ts": TS(
    "import { SG } from '@repo/theme/signet';\nexport const AV = SG;",
  ),
  "packages/hooks/src/names.ts": TS("export const NM = 1;"),
  "packages/hooks/src/sized.ts": TS(
    "import { TK } from '@repo/theme/tokens';\nexport const SZ = TK;",
  ),
};

const FENCE_APP = {
  "apps/app/tsconfig.json": JSON.stringify({
    compilerOptions: { paths: { "@/*": ["./*"] } },
    include: ["**/*.ts"],
  }),
  // Legacy.
  "apps/app/components/button.ts": TS("export const B = 1;"),
  "apps/app/lib/theme.ts": TS("export const T = 1;"),
  "apps/app/lib/surfaces.ts": TS("export const G = 1;"),
  "apps/app/lib/status-tone-hue.ts": TS("export const SH = 1;"),
  "apps/app/app/(app)/chat.ts": TS("export const L = 1;"),
  // The app's root beside the route groups: legacy on both apps, since the
  // phone's new tree is only its `(app)` and `(auth)` groups since the flip.
  "apps/app/app/root.ts": TS("export const R = 1;"),
  "apps/app/tailwind.config.ts": TS("export default {};"),
  // Legacy may import the new tree (the switch row opens it); never the reverse.
  "apps/app/app/(app)/home.ts": TS(
    "import { S } from '../../frapp/shell';\nexport const H = S;",
  ),
  // The phone's plumbing: open there, legacy on web.
  "apps/app/lib/frapp-client.ts": TS("export const C = 1;"),
  // Open on the phone by its path, and it imports nothing of the app's own
  // legacy: only the legacy theme, which the chain rule follows into.
  "apps/app/lib/tinted.ts": TS(
    "import { SG } from '@repo/theme/signet';\nexport const TN = SG;",
  ),
  // Open on the phone by its path, but it wraps a legacy component.
  "apps/app/lib/wrapper.ts": TS(
    "import { B } from '../components/button';\nexport const W = B;",
  ),

  "apps/app/frapp/shell.ts": TS("export const S = 1;"),
  // Direct imports, by relative path and by the `@/` alias.
  "apps/app/frapp/direct.ts": TS(
    "import { B } from '@/components/button';\nimport { S } from './shell';\n" +
      "import { T } from '../lib/theme';\nimport { G } from '@/lib/surfaces';\n" +
      "import { SH } from '@/lib/status-tone-hue';\nimport { C } from '../lib/frapp-client';\n" +
      "export const X = [B, S, T, G, SH, C];",
  ),
  "apps/app/app/(app)/(frapp)/x/messages.ts": TS(
    "import { L } from '../../chat';\nimport { S } from '@/frapp/shell';\n" +
      "import { R } from '@/app/root';\nexport const M = [L, S, R];",
  ),
  // The pass-through: an open module that leads to legacy.
  "apps/app/frapp/through.ts": TS(
    "import { W } from '@/lib/wrapper';\nexport const X = W;",
  ),
  // `@repo/theme`: fenced whole, but for the two token modules.
  "apps/app/frapp/themed.ts": TS(
    "import { SG } from '@repo/theme/signet';\nimport { NG } from '@repo/theme/nav-glyphs';\n" +
      "import preset from '@repo/theme/tailwind';\nexport const X = [SG, NG, preset];",
  ),
  "apps/app/frapp/tokens.ts": TS(
    "import { TK } from '@repo/theme/tokens';\nimport '@repo/theme/frapp.css';\n" +
      "export const X = TK;",
  ),
  "apps/app/frapp/root-config.ts": TS(
    "import config from '@/tailwind.config';\nexport const X = config;",
  ),
  // A shared package is open to import, and the chain rule follows what it
  // reaches: a package module that reads the legacy theme fails the new-tree
  // file that leads to it (#6515).
  "apps/app/frapp/data.ts": TS(
    "import { AV } from '@repo/hooks';\nexport const X = AV;",
  ),
  // A package module that reads nothing of the look, or only the new tree's
  // own tokens, stays open.
  "apps/app/frapp/clean-data.ts": TS(
    "import { NM } from '@repo/hooks/names';\nimport { SZ } from '@repo/hooks/sized';\n" +
      "export const X = [NM, SZ];",
  ),
  // A lib/ module that reads the legacy theme and nothing else fenced.
  "apps/app/frapp/via-lib.ts": TS(
    "import { TN } from '@/lib/tinted';\nexport const X = TN;",
  ),
  // Only a spec's filename is exempt. A config file or a test helper under the
  // new tree can ship, or be imported by a file that does.
  "apps/app/frapp/screen.spec.ts": TS(
    "import { B } from '../components/button';\nexport const P = B;",
  ),
  "apps/app/frapp/rows.config.ts": TS(
    "import { B } from '../components/button';\nexport const R = B;",
  ),
  "apps/app/frapp/uses-config.ts": TS(
    "import { R } from './rows.config';\nexport const X = R;",
  ),
  "apps/app/frapp/test/fixtures.ts": TS(
    "import { B } from '../../components/button';\nexport const F = B;",
  ),
};

function cruiseFenceProbe(workspace) {
  const root = mkdtempSync(path.join(tmpdir(), "depcruise-fence-"));
  try {
    writeTree(root, { ...THEME_PACKAGE, ...HOOKS_PACKAGE, ...FENCE_APP });
    linkPackage(root, "theme", path.join(root, "packages/theme"));
    linkPackage(root, "hooks", path.join(root, "packages/hooks"));
    return cruiseFence(workspace, root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const THEME = "../../packages/theme/src";
const HOOKS = "../../packages/hooks/src";

test("new-ui-no-legacy: the new tree imports no legacy UI, on web", () => {
  const hits = cruiseFenceProbe("apps/web");
  assert.deepEqual(hits["new-ui-no-legacy"], [
    "app/(app)/(frapp)/x/messages.ts -> app/(app)/chat.ts",
    "app/(app)/(frapp)/x/messages.ts -> app/root.ts",
    "frapp/direct.ts -> components/button.ts",
    "frapp/direct.ts -> lib/frapp-client.ts",
    "frapp/direct.ts -> lib/status-tone-hue.ts",
    "frapp/direct.ts -> lib/surfaces.ts",
    "frapp/direct.ts -> lib/theme.ts",
    "frapp/root-config.ts -> tailwind.config.ts",
    "frapp/rows.config.ts -> components/button.ts",
    "frapp/test/fixtures.ts -> components/button.ts",
    `frapp/themed.ts -> ${THEME}/nav-glyphs.ts`,
    `frapp/themed.ts -> ${THEME}/signet.ts`,
    `frapp/themed.ts -> ${THEME}/tailwind.config.ts`,
    "frapp/through.ts -> lib/wrapper.ts",
    "frapp/via-lib.ts -> lib/tinted.ts",
  ]);
  // The chain: the legacy theme through a shared package (`data.ts`). On web
  // `lib/wrapper` and `lib/tinted` are fenced themselves, so `through.ts` and
  // `via-lib.ts` fail above, at their own import, and the walk stops there:
  // what a fenced module goes on to import is never listed. `uses-config.ts`
  // leads to `rows.config.ts`, whose import is reported above, once.
  // `clean-data.ts` and `tokens.ts` lead to nothing fenced.
  assert.deepEqual(hits["new-ui-no-legacy-reachable"], [
    `frapp/data.ts -> ${HOOKS}/index.ts -> ${HOOKS}/avatar.ts -> ${THEME}/signet.ts`,
  ]);
});

// Web's `lib/` is fenced whole but for the plumbing a root must go through,
// named module by module in `web-plumbing-modules.cjs` (#6447). Two cruises
// of one probe prove every line of that list, both ways: a named module is
// open to the new tree, and a named module that leads to legacy UI still
// fails the new-tree file that imports it. A neighbour in the same folder
// that is not on the list stays fenced, so no folder is open by accident.
const { WEB_PLUMBING_MODULES } = createRequire(import.meta.url)(
  "./web-plumbing-modules.cjs",
);

function cruiseWebPlumbing({ leadsToLegacy }) {
  const stub = leadsToLegacy
    ? "import { B } from '@/components/button';\nexport const P = B;"
    : "export const P = 1;";
  const files = {
    "apps/app/tsconfig.json": JSON.stringify({
      compilerOptions: { paths: { "@/*": ["./*"] } },
      include: ["**/*.ts"],
    }),
    "apps/app/components/button.ts": TS("export const B = 1;"),
    // In a folder the list names modules of, and not itself on the list.
    "apps/app/lib/auth/neighbour.ts": TS("export const N = 1;"),
    "apps/app/frapp/neighbour.ts": TS(
      "import { N } from '@/lib/auth/neighbour';\nexport const X = N;",
    ),
  };
  WEB_PLUMBING_MODULES.forEach((name, index) => {
    files[`apps/app/lib/${name}.ts`] = TS(stub);
    files[`apps/app/frapp/plumbing-${index}.ts`] = TS(
      `import { P } from '@/lib/${name}';\nexport const X = P;`,
    );
  });
  const root = mkdtempSync(path.join(tmpdir(), "depcruise-plumbing-"));
  try {
    writeTree(root, { ...THEME_PACKAGE, ...HOOKS_PACKAGE, ...files });
    linkPackage(root, "theme", path.join(root, "packages/theme"));
    linkPackage(root, "hooks", path.join(root, "packages/hooks"));
    return cruiseFence("apps/web", root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("new-ui-no-legacy: on web, every named plumbing module is open to the new tree, and nothing beside it", () => {
  const hits = cruiseWebPlumbing({ leadsToLegacy: false });
  assert.deepEqual(hits["new-ui-no-legacy"], [
    "frapp/neighbour.ts -> lib/auth/neighbour.ts",
  ]);
  assert.deepEqual(hits["new-ui-no-legacy-reachable"], []);
});

test("new-ui-no-legacy: on web, a named plumbing module that leads to legacy UI still fails, whichever it is", () => {
  const hits = cruiseWebPlumbing({ leadsToLegacy: true });
  // The import of the open module itself is still legal: the chain is what
  // fails, at the legacy component each one now leads to.
  assert.deepEqual(hits["new-ui-no-legacy"], [
    "frapp/neighbour.ts -> lib/auth/neighbour.ts",
  ]);
  assert.deepEqual(
    hits["new-ui-no-legacy-reachable"],
    WEB_PLUMBING_MODULES.map(
      (name, index) =>
        `frapp/plumbing-${index}.ts -> lib/${name}.ts -> components/button.ts`,
    ).sort(),
  );
});

test("new-ui-no-legacy: every named plumbing module is a module of web's lib/", () => {
  // A renamed or deleted module must not leave a line that opens nothing,
  // or opens whatever is later written at that path.
  assert.ok(WEB_PLUMBING_MODULES.length > 0);
  assert.equal(new Set(WEB_PLUMBING_MODULES).size, WEB_PLUMBING_MODULES.length);
  for (const name of WEB_PLUMBING_MODULES) {
    const base = path.join(REPO_ROOT, "apps/web/lib", name);
    assert.ok(
      [".ts", ".tsx", ".js"].some((ext) => existsSync(base + ext)),
      `apps/web/lib/${name} is named in web-plumbing-modules.cjs and is not a module`,
    );
  }
});

test("new-ui-no-legacy: on the phone, lib/ plumbing stays open but not its look modules, nor what a lib/ module leads to", () => {
  const hits = cruiseFenceProbe("apps/mobile");
  // Since the flip (#6460) the phone's `(app)` group is the new tree's, so
  // a screen there may import another; the root beside it stays fenced.
  assert.deepEqual(hits["new-ui-no-legacy"], [
    "app/(app)/(frapp)/x/messages.ts -> app/root.ts",
    "frapp/direct.ts -> components/button.ts",
    "frapp/direct.ts -> lib/status-tone-hue.ts",
    "frapp/direct.ts -> lib/surfaces.ts",
    "frapp/direct.ts -> lib/theme.ts",
    "frapp/rows.config.ts -> components/button.ts",
    "frapp/test/fixtures.ts -> components/button.ts",
    `frapp/themed.ts -> ${THEME}/nav-glyphs.ts`,
    `frapp/themed.ts -> ${THEME}/signet.ts`,
    `frapp/themed.ts -> ${THEME}/tailwind.config.ts`,
  ]);
  // `frapp/through.ts -> lib/wrapper.ts` and `frapp/via-lib.ts ->
  // lib/tinted.ts` are open edges; the chains are not. A `lib/` module that
  // reads the legacy theme does not have to be named a look module to be
  // caught, and neither does a shared package's (`data.ts`).
  assert.deepEqual(hits["new-ui-no-legacy-reachable"], [
    `frapp/data.ts -> ${HOOKS}/index.ts -> ${HOOKS}/avatar.ts -> ${THEME}/signet.ts`,
    "frapp/through.ts -> lib/wrapper.ts -> components/button.ts",
    `frapp/via-lib.ts -> lib/tinted.ts -> ${THEME}/signet.ts`,
  ]);
});

// The probe's `@repo/theme` is a stand-in. This cruises the real package from
// a new-tree file that imports every subpath it exports, so the fence is
// pinned to the paths those really resolve to: all fenced, but for the token
// modules once #6444 adds them, the symbol register (#7952), the role tints
// (#8176), Frapp's pictures (#9088) and the phone's own styles.
test("new-ui-no-legacy: every export of the real @repo/theme is fenced, but for the modules it opens by name", () => {
  const themeDir = path.join(REPO_ROOT, "packages/theme");
  const { exports } = JSON.parse(
    readFileSync(path.join(themeDir, "package.json"), "utf8"),
  );
  const OPEN =
    /^\.\/src\/((tokens|ink|paper)\.ts|frapp\.css|symbols\.ts|role-tint\.ts|crest\.ts|art\/(draw|empty\/index|pictures\/index)\.ts|phone\/(index|density)\.ts)$/;
  const subpaths = Object.entries(exports).map(([key, target]) => ({
    specifier: `@repo/theme/${key.slice(2)}`,
    file: path.basename(target),
    open: OPEN.test(target),
  }));
  assert.ok(subpaths.length >= 10, "read the package's exports");

  for (const workspace of ["apps/web", "apps/mobile"]) {
    const root = mkdtempSync(path.join(tmpdir(), "depcruise-fence-"));
    try {
      writeTree(root, {
        "apps/app/tsconfig.json": FENCE_APP["apps/app/tsconfig.json"],
        "apps/app/frapp/themed.ts": TS(
          subpaths.map((s) => `import '${s.specifier}';`).join("\n"),
        ),
      });
      linkPackage(root, "theme", themeDir);
      const fenced = cruiseFence(workspace, root)["new-ui-no-legacy"].map(
        (hit) => path.basename(hit),
      );
      assert.deepEqual(
        fenced,
        subpaths
          .filter((s) => !s.open)
          .map((s) => s.file)
          .sort(),
        workspace,
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
});

// The shared components (`packages/ui/README.md`). The real tree keeps every
// line of these, so the gate is green with or without the rules; this pins
// each to the import it exists to catch.
const UI_PACKAGE = {
  "package.json": JSON.stringify({
    name: "@repo/ui",
    dependencies: { react: "*", "react-native": "*" },
  }),
  "node_modules/react/package.json": JSON.stringify({
    name: "react",
    main: "index.js",
  }),
  "node_modules/react/index.js": TS("module.exports = {};"),
  "node_modules/react-native/package.json": JSON.stringify({
    name: "react-native",
    main: "index.js",
  }),
  "node_modules/react-native/index.js": TS("module.exports = {};"),
  "src/look/look.ts": TS("export const look = 1;"),
  "src/look/web.ts": TS("export const web = 1;"),
  "src/look/phone.ts": TS(
    "import { S } from 'react-native';\nexport const phone = S;",
  ),
  // As a real folder is: each drawing takes its own side.
  "src/card/card.look.ts": TS(
    "import { look } from '../look/look';\nexport const cardLook = look;",
  ),
  "src/card/card.model.ts": TS(
    "import type { ReactNode } from 'react';\nexport type Card = ReactNode;",
  ),
  "src/card/card.web.tsx": TS(
    "import { web } from '../look/web';\nimport type { Card } from './card.model';\nexport const C: Card = web;",
  ),
  "src/card/card.phone.tsx": TS(
    "import { View } from 'react-native';\nimport { phone } from '../look/phone';\n" +
      "import { cardLook } from './card.look';\nexport const C = [View, phone, cardLook];",
  ),
  // And each line crossed.
  "src/odd/odd.model.ts": TS(
    "import { useState } from 'react';\nexport const M = useState;",
  ),
  "src/odd/odd.look.ts": TS(
    "import { S } from 'react-native';\nexport const L = S;",
  ),
  "src/odd/odd.states.ts": TS(
    "import { phone } from '../look/phone';\nimport { C } from '../card/card.web';\n" +
      "export const S = [phone, C];",
  ),
  "src/odd/odd.web.tsx": TS(
    "import { phone } from '../look/phone';\nimport { C } from '../card/card.phone';\nexport const O = [phone, C];",
  ),
  "src/odd/odd.phone.tsx": TS(
    "import { web } from '../look/web';\nexport const O = web;",
  ),
};

function cruiseUi(workspace, files) {
  const root = mkdtempSync(path.join(tmpdir(), "depcruise-ui-"));
  try {
    writeTree(root, files);
    return hitsOf(cruise(path.join(root, workspace), workspace), "ui-");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// The tokens as React Native styles sit outside `packages/ui`, so each
// importer reaches them the way the real one does.
const PHONE_THEME = {
  "packages/theme/src/phone/index.ts": TS("export const text = 1;"),
};

const under = (dir, files) =>
  Object.fromEntries(
    Object.entries(files).map(([file, body]) => [`${dir}/${file}`, body]),
  );

test("packages/ui: a decision runs on neither platform, and the two drawings stay apart", () => {
  assert.deepEqual(cruiseUi("packages/ui", under("packages/ui", UI_PACKAGE)), [
    "ui-decisions-are-plain: src/odd/odd.look.ts -> node_modules/react-native/index.js",
    "ui-decisions-are-plain: src/odd/odd.model.ts -> node_modules/react/index.js",
    "ui-decisions-are-plain: src/odd/odd.states.ts -> src/card/card.web.tsx",
    "ui-decisions-are-plain: src/odd/odd.states.ts -> src/look/phone.ts",
    "ui-drawings-stay-apart: src/odd/odd.phone.tsx -> src/look/web.ts",
    "ui-drawings-stay-apart: src/odd/odd.web.tsx -> src/card/card.phone.tsx",
    "ui-drawings-stay-apart: src/odd/odd.web.tsx -> src/look/phone.ts",
  ]);
});

test("the phone's theme is out of reach of web, and of a decision", () => {
  const probe = (up) =>
    TS(
      `import { text } from '${up}packages/theme/src/phone/index';\nexport const X = text;`,
    );
  const theme = "packages/theme/src/phone/index.ts";
  assert.deepEqual(
    cruiseUi("apps/web", {
      ...PHONE_THEME,
      "apps/web/src/a.ts": probe("../../../"),
    }),
    [`ui-own-side-only: src/a.ts -> ../../${theme}`],
  );
  assert.deepEqual(
    cruiseUi("apps/mobile", {
      ...PHONE_THEME,
      "apps/mobile/src/a.ts": probe("../../../"),
    }),
    [],
  );
  assert.deepEqual(
    cruiseUi("packages/ui", {
      ...PHONE_THEME,
      "packages/ui/src/a/a.look.ts": probe("../../../../"),
      "packages/ui/src/a/a.web.tsx": probe("../../../../"),
      "packages/ui/src/a/a.phone.tsx": probe("../../../../"),
    }),
    [
      `ui-decisions-are-plain: src/a/a.look.ts -> ../theme/src/phone/index.ts`,
      `ui-drawings-stay-apart: src/a/a.web.tsx -> ../theme/src/phone/index.ts`,
    ],
  );
});

test("each app takes its own side of packages/ui, and only that", () => {
  const files = under("packages/ui", UI_PACKAGE);
  const probe = TS(
    "import { C } from '../../../packages/ui/src/card/card.web';\n" +
      "import { C as P } from '../../../packages/ui/src/card/card.phone';\nexport const X = [C, P];",
  );
  for (const [app, other] of [
    ["apps/web", "phone"],
    ["apps/mobile", "web"],
  ]) {
    assert.deepEqual(
      cruiseUi(app, { ...files, [`${app}/src/probe.ts`]: probe }),
      [
        `ui-own-side-only: src/probe.ts -> ../../packages/ui/src/card/card.${other}.tsx`,
      ],
    );
  }
});
