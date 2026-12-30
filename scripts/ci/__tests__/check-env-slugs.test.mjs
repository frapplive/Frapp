import { test } from "node:test";
import assert from "node:assert/strict";

// check-env-slugs.mjs is a general-purpose gate under scripts/ (a peer of the other
// check-*.mjs gates); its test lives here so the existing `test:ci-scripts` glob
// (scripts/ci/__tests__/*.test.mjs) runs it — hence the ../../ reach up.
import {
  INFISICAL_ENV_SLUGS,
  canonicalSection,
  envSlugRe,
  infisicalConfigSlugs,
  lineOf,
  packageJsonEnvRe,
  unknownSlugsIn,
} from "../../check-env-slugs.mjs";

// Every case here is a way this gate could pass while asserting nothing. That matters more
// than usual: the bug it exists to catch (`--env=local`, an environment that does not
// exist) produced no warning anywhere — it just failed to resolve — so a disarmed gate
// would restore exactly the silence that let it live in `package.json` for months.

// ── the canonical list ──────────────────────────────────────────────────────
//
// Pinned deliberately. If someone "fixes" a failure by widening this list instead of
// fixing the reference, this test is what objects.

test("mirrors the two real Infisical environments", () => {
  assert.deepEqual(INFISICAL_ENV_SLUGS, ["dev", "prod"]);
});

test("does not contain a slug that never existed, or staging, deleted 2026-12-24 (#7643)", () => {
  for (const bogus of ["local", "production", "development", "staging"]) {
    assert.ok(
      !INFISICAL_ENV_SLUGS.includes(bogus),
      `"${bogus}" is not an environment Infisical has — it must never be accepted`,
    );
  }
});

// ── unknownSlugsIn ──────────────────────────────────────────────────────────

const ENV_RE = packageJsonEnvRe;

test("flags the original package.json bug", () => {
  const found = unknownSlugsIn(
    'npx infisical run --env=local --path=/ -- npm run dev',
    ENV_RE(),
  );
  assert.deepEqual(found, [{ line: 1, found: "local" }]);
});

test("sees the slug through the repo's wrapper script (#6569)", () => {
  // The dev:* scripts call `node scripts/infisical.mjs run`, not `infisical run`; a
  // pattern that missed the `.mjs` would pass package.json having checked nothing.
  assert.deepEqual(
    unknownSlugsIn("node scripts/infisical.mjs run --env=local --path=/ -- npm run dev", ENV_RE()),
    [{ line: 1, found: "local" }],
  );
});

test("accepts every real slug", () => {
  for (const slug of INFISICAL_ENV_SLUGS) {
    assert.deepEqual(
      unknownSlugsIn(`infisical run --env=${slug} --path=/`, ENV_RE()),
      [],
      `${slug} is real and must pass`,
    );
  }
});

test("finds every occurrence, not just the first", () => {
  // The real regression put the same wrong slug on five consecutive lines. A gate that
  // reports one and stops sends someone to fix a fifth of the problem.
  const text = ["a", "b", "c"]
    .map(() => "infisical run --env=local --path=/")
    .join("\n");
  assert.equal(unknownSlugsIn(text, ENV_RE()).length, 3);
});

test("reports the line number the reader has to open", () => {
  const text = `line one\nline two\ninfisical run --env=nope --path=/`;
  assert.deepEqual(unknownSlugsIn(text, ENV_RE()), [{ line: 3, found: "nope" }]);
});

test("matches the workflow env-slug form, quoted or not", () => {
  for (const slug of [`"staging"`, `'staging'`, "staging"]) {
    assert.deepEqual(unknownSlugsIn(`env-slug: ${slug}`, envSlugRe()), [{ line: 1, found: "staging" }], slug);
  }
  assert.deepEqual(unknownSlugsIn(`env-slug: 'prod'`, envSlugRe()), []);
  assert.deepEqual(unknownSlugsIn("env-slug: ${{ inputs.env-slug }}", envSlugRe()), []);
  // An action's own input definition has nothing on the line.
  assert.deepEqual(unknownSlugsIn("  env-slug:\n    description: x", envSlugRe()), []);
});

test("an empty or slug-free document is not a violation", () => {
  assert.deepEqual(unknownSlugsIn("", ENV_RE()), []);
  assert.deepEqual(unknownSlugsIn("no slugs here at all", ENV_RE()), []);
});

// ── infisicalConfigSlugs ────────────────────────────────────────────────────

test("collects defaultEnvironment and every branch mapping", () => {
  assert.deepEqual(
    infisicalConfigSlugs({
      defaultEnvironment: "dev",
      gitBranchToEnvironmentMapping: { main: "dev", production: "prod" },
    }),
    [
      ["defaultEnvironment", "dev"],
      ["gitBranchToEnvironmentMapping.main", "dev"],
      ["gitBranchToEnvironmentMapping.production", "prod"],
    ],
  );
});

test("surfaces the real .infisical.json bug — branch `production` mapped to slug `production`", () => {
  const claims = infisicalConfigSlugs({
    defaultEnvironment: "local",
    gitBranchToEnvironmentMapping: { main: "dev", production: "production" },
  });
  const bad = claims.filter(([, slug]) => !INFISICAL_ENV_SLUGS.includes(slug));
  assert.deepEqual(bad, [
    ["defaultEnvironment", "local"],
    ["gitBranchToEnvironmentMapping.production", "production"],
  ]);
});

test("tolerates a config missing either key", () => {
  assert.deepEqual(infisicalConfigSlugs({}), []);
  assert.deepEqual(infisicalConfigSlugs(null), []);
  assert.deepEqual(infisicalConfigSlugs({ defaultEnvironment: "dev" }), [
    ["defaultEnvironment", "dev"],
  ]);
});

// ── canonicalSection ────────────────────────────────────────────────────────

test("extracts the environment table and stops at the section rule", () => {
  const doc = [
    "# Env reference",
    "## Infisical Environments",
    "| Development | `dev` |",
    "",
    "---",
    "",
    "## Something Else",
    "| bogus | `local` |",
  ].join("\n");
  const section = canonicalSection(doc);
  assert.match(section, /`dev`/);
  // Must not bleed into later sections, or an unrelated mention would satisfy the check.
  assert.doesNotMatch(section, /`local`/);
});

test("returns null when the section is absent rather than throwing", () => {
  assert.equal(canonicalSection("# no such heading"), null);
  assert.equal(canonicalSection(null), null);
});

// ── lineOf ──────────────────────────────────────────────────────────────────

test("is 1-indexed so output matches an editor", () => {
  assert.equal(lineOf("abc", 0), 1);
  assert.equal(lineOf("a\nb\nc", 4), 3);
});
