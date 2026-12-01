import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
// `dependency-cruiser` job (`npm run check:dep-cruiser:rules`), not with the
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

function cruiseFixture(rulePrefix = "api-modules-wiring-only") {
  const dir = mkdtempSync(path.join(tmpdir(), "depcruise-modules-"));
  try {
    for (const [file, body] of Object.entries(FIXTURE)) {
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      writeFileSync(path.join(dir, file), body);
    }
    let stdout;
    try {
      stdout = execFileSync(
        process.execPath,
        [
          DEPCRUISE_BIN,
          "src",
          "--config",
          CONFIG_PATH,
          "--output-type",
          "json",
        ],
        {
          cwd: dir,
          encoding: "utf8",
          env: {
            ...process.env,
            DEPCRUISE_WORKSPACE: "apps/api",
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
    if (!stdout || !stdout.trim().startsWith("{")) {
      throw new Error(`depcruise produced no report:\n${stdout ?? ""}`);
    }
    return JSON.parse(stdout)
      .summary.violations.filter((v) => v.rule.name.startsWith(rulePrefix))
      .map((v) => `${v.rule.name}: ${v.from} -> ${v.to}`)
      .sort();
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

// The UI cutover's fence (#6443): the new tree imports no legacy UI. The real
// tree's new code imports none, so the gate is green with or without the rule;
// this pins it on a probe in each app.
function cruiseApp(workspace, files) {
  const dir = mkdtempSync(path.join(tmpdir(), "depcruise-fence-"));
  try {
    for (const [file, body] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      writeFileSync(path.join(dir, file), body);
    }
    let stdout;
    try {
      stdout = execFileSync(
        process.execPath,
        [DEPCRUISE_BIN, ".", "--config", CONFIG_PATH, "--output-type", "json"],
        {
          cwd: dir,
          encoding: "utf8",
          env: {
            ...process.env,
            DEPCRUISE_WORKSPACE: workspace,
            DEPCRUISE_SIBLING_APPS: "",
          },
        },
      );
    } catch (error) {
      stdout = error.stdout;
    }
    if (!stdout || !stdout.trim().startsWith("{")) {
      throw new Error(`depcruise produced no report:\n${stdout ?? ""}`);
    }
    return JSON.parse(stdout)
      .summary.violations.filter((v) => v.rule.name === "new-ui-no-legacy")
      .map((v) => `${v.from} -> ${v.to}`)
      .sort();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const FENCE_FILES = {
  "components/button.ts": "export const B = 1;\n",
  "lib/theme.ts": "export const T = 1;\n",
  "lib/frapp-client.ts": "export const C = 1;\n",
  "app/(app)/chat.ts": "export const L = 1;\n",
  // Legacy may import the new tree (the switch row opens it); never the reverse.
  "app/(app)/home.ts": "import { S } from '../../frapp/shell';\nexport const H = S;\n",
  "frapp/shell.ts": "export const S = 1;\n",
  "frapp/screen.ts":
    "import { B } from '../components/button';\nimport { S } from './shell';\n" +
    "import { T } from '../lib/theme';\nimport { C } from '../lib/frapp-client';\n" +
    "export const X = [B, S, T, C];\n",
  "app/(app)/(frapp)/x/messages.ts":
    "import { L } from '../../chat';\nimport { S } from '../../../../frapp/shell';\n" +
    "export const M = [L, S];\n",
  // A spec never ships, so it may reach across to set up a test.
  "frapp/screen.spec.ts": "import { B } from '../components/button';\nexport const P = B;\n",
};

test("new-ui-no-legacy: the new tree imports no legacy UI, on web", () => {
  assert.deepEqual(cruiseApp("apps/web", FENCE_FILES), [
    "app/(app)/(frapp)/x/messages.ts -> app/(app)/chat.ts",
    "frapp/screen.ts -> components/button.ts",
    "frapp/screen.ts -> lib/frapp-client.ts",
    "frapp/screen.ts -> lib/theme.ts",
  ]);
});

test("new-ui-no-legacy: on the phone, lib/ plumbing stays open but not its theme", () => {
  assert.deepEqual(cruiseApp("apps/mobile", FENCE_FILES), [
    "app/(app)/(frapp)/x/messages.ts -> app/(app)/chat.ts",
    "frapp/screen.ts -> components/button.ts",
    "frapp/screen.ts -> lib/theme.ts",
  ]);
});
