import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";

import { pairedShells, UI_PAIRS } from "../packages/eslint-config/ui-pairs.js";
import { pairNotices } from "./ci/ui-pairs-notice.mjs";

// The paired-screen register (#7629, packages/eslint-config/ui-pairs.js) held
// to the tree: every file it names exists, each shell reads its pair's anatomy
// and the pair's model, each contract spec draws the shared states with
// nothing skipped, and the pair's lint rules reach every registered shell
// through its app's real config. Runs in `npm run check:ui-rules`, a step of
// the required `lint-and-typecheck` job.

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const read = (file) => readFileSync(path.join(REPO_ROOT, file), "utf8");
const moduleOf = (file) => path.basename(file).replace(/\.tsx?$/, "");

const linters = new Map();
async function hits(app, file, code) {
  if (!linters.has(app))
    linters.set(app, new ESLint({ cwd: path.join(REPO_ROOT, "apps", app) }));
  const [result] = await linters
    .get(app)
    .lintText(code, { filePath: path.join(REPO_ROOT, file) });
  return result.messages
    .filter(
      (m) => m.ruleId === "no-restricted-syntax" && m.message.includes("#7629"),
    )
    .map((m) => m.message);
}

for (const pair of UI_PAIRS) {
  const shells = [...pair.web.shells, ...pair.phone.shells];

  test(`${pair.name}: every file the register names exists`, () => {
    for (const file of [
      pair.model,
      pair.states,
      pair.web.contract,
      pair.phone.contract,
      pair.web.glyphMap,
      ...shells,
    ]) {
      assert.ok(
        existsSync(path.join(REPO_ROOT, file)),
        `${file} is registered but missing`,
      );
    }
  });

  test(`${pair.name}: each shell reads the anatomy, and each side's shells the model`, () => {
    for (const file of shells)
      assert.match(
        read(file),
        new RegExp(`\\b${pair.anatomy}\\b`),
        `${file} does not read ${pair.anatomy}`,
      );
    const model = moduleOf(pair.model);
    for (const side of [pair.web.shells, pair.phone.shells]) {
      assert.ok(
        side.some((file) => read(file).includes(`/${model}"`)),
        `none of ${side.join(", ")} imports the shared model (${model})`,
      );
    }
  });

  test(`${pair.name}: each contract spec draws the shared states, the sizes too, with nothing skipped`, () => {
    const states = moduleOf(pair.states);
    for (const [side, file] of [
      ["web", pair.web.contract],
      ["phone", pair.phone.contract],
    ]) {
      const spec = read(file);
      assert.ok(
        spec.includes(`/${states}"`),
        `${file} does not import the shared states (${states})`,
      );
      assert.ok(
        spec.includes(`statesFor("${side}")`),
        `${file} does not draw statesFor("${side}")`,
      );
      assert.match(
        spec,
        /_SIZED_PARTS\b/,
        `${file} does not measure the anatomy's sized parts`,
      );
      assert.doesNotMatch(
        spec,
        /\b(?:describe|it|test)\.(?:skip|only|todo)\b|\bx(?:it|describe)\(/,
        `${file} skips or narrows a test`,
      );
    }
  });

  test(`${pair.name}: the register's glyph names are the anatomy's`, async () => {
    const { [pair.anatomy]: anatomy } = await import("@repo/theme/tokens");
    assert.deepEqual(
      [...pair.phone.glyphs].sort(),
      [...new Set(Object.values(anatomy.glyph))].sort(),
    );
    const map = read(pair.web.glyphMap);
    for (const icon of pair.web.icons)
      assert.match(
        map,
        new RegExp(`:\\s*${icon},`),
        `${pair.web.glyphMap} draws no glyph as ${icon}`,
      );
  });

  test(`${pair.name}: the pair's rules fire in every one of its shells, and not in the glyph map`, async () => {
    const icon = pair.web.icons[0];
    // Each probe is one way to pick a glyph the anatomy names: by name,
    // through lucide's `…Icon` and `Lucide…` aliases, under a local alias,
    // through the whole icon set, and through a deep path.
    const webProbes = [
      `import { ${icon} } from "lucide-react";\nexport const A = ${icon};\n`,
      `import { ${icon}Icon } from "lucide-react";\nexport const A = ${icon}Icon;\n`,
      `import { Lucide${icon} } from "lucide-react";\nexport const A = Lucide${icon};\n`,
      `import { ${icon} as Glyph } from "lucide-react";\nexport const A = Glyph;\n`,
      `import * as Icons from "lucide-react";\nexport const A = Icons;\n`,
      `import Glyph from "lucide-react/dist/esm/icons/x";\nexport const A = Glyph;\n`,
    ];
    const named = (messages) =>
      messages.filter((m) => m.startsWith(`${pair.name} is a registered`));
    for (const file of pair.web.shells)
      for (const code of webProbes)
        assert.equal(
          named(await hits("web", file, code)).length,
          1,
          `${file}: ${code}`,
        );
    assert.deepEqual(await hits("web", pair.web.glyphMap, webProbes[0]), []);
    const glyph = pair.phone.glyphs[0];
    const phoneProbe = `import { Symbol } from "../ui/symbol";\nexport const A = () => <Symbol name="${glyph}" />;\nexport const B = () => <Symbol name={"${glyph}"} />;\n`;
    for (const file of pair.phone.shells)
      assert.equal(
        named(await hits("mobile", file, phoneProbe)).length,
        2,
        file,
      );
  });
}

test("pairedShells gives each app's shells relative to the app", () => {
  assert.ok(pairedShells("web").includes("frapp/chat/composer.tsx"));
  assert.ok(pairedShells("mobile").includes("frapp/ui/send-button.tsx"));
});

test("the advisory notice names the twin when one side's shell changes alone", () => {
  const [pair] = UI_PAIRS;
  const phoneOnly = pairNotices([pair.phone.shells[1]]);
  assert.equal(phoneOnly.length, 1);
  assert.match(phoneOnly[0], /changes the phone's shell and not web's/);
  assert.ok(phoneOnly[0].includes(pair.web.shells[0]));
  // Both sides, or the shared contract with one side: nothing to say.
  assert.deepEqual(pairNotices([pair.phone.shells[0], pair.web.shells[0]]), []);
  assert.deepEqual(pairNotices([pair.web.shells[0], pair.states]), []);
  assert.deepEqual(pairNotices(["README.md"]), []);
});
