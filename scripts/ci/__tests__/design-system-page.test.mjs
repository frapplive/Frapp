import { strict as assert } from "node:assert";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import { generate } from "../../design-system-page.mjs";

/**
 * Holds `npm run design-system:page` (scripts/design-system-page.mjs, #6448)
 * to what the Design System artifact type can read, so a token added to
 * `packages/theme/src/tokens.ts` can't quietly drop off Paul's design system
 * page, or reach it under a name the page refuses.
 *
 * The grammar asserted here is the type's own (`artifact-type/reference/format.md`
 * on the artifact, read 2026-12-01): a token's name, the colour forms it
 * reads, and that every family but `type` shares one namespace. The generator
 * itself stops when it names a CSS variable `frapp.css` doesn't define, so a
 * run that returns has already passed that check.
 */

const out = mkdtempSync(join(tmpdir(), "design-system-page-"));
after(() => rmSync(out, { recursive: true, force: true }));

const { files, warnings } = await generate(["--out", out, "--new-index"]);
const read = (path) => readFileSync(join(out, path), "utf8");
const tokens = JSON.parse(read("project/tokens.json"));
const families = Object.entries(tokens).filter(([key, value]) => key !== "type" && Array.isArray(value?.tokens));
const flat = families.flatMap(([family, value]) => value.tokens.map((token) => ({ family, ...token })));

const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const NUMBER = String.raw`-?\d*\.?\d+%?`;
const COLOUR = new RegExp(
  String.raw`^(#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|(rgba?|hsla?|oklch|oklab|lab|lch)\(\s*${NUMBER}(\s*[,/ ]\s*${NUMBER})*\s*\))$`,
  "i",
);

test("every family the page lists is a list of tokens, and there are no more than it shows", () => {
  assert.deepEqual(
    families.map(([family]) => family),
    ["color", "spacing", "radius", "shadow", "size", "weight", "layer", "opacity"],
  );
  // format.md: at most 12 families, 600 colours, 60 tokens in any other family.
  for (const [family, value] of families) {
    assert.ok(value.tokens.length > 0, `${family} is empty`);
    assert.ok(value.tokens.length <= (family === "color" ? 600 : 60), `${family} has too many tokens to show`);
  }
  assert.deepEqual(tokens.color.themes, [{ id: "dark", name: "Dark" }]);
});

test("every token name is one the page accepts, used once", () => {
  for (const token of flat) assert.match(token.name, NAME, `${token.family}: ${token.name}`);
  const seen = new Set();
  for (const { name } of flat) {
    assert.ok(!seen.has(name), `${name} is used twice, and the page drops a duplicate`);
    seen.add(name);
  }
  for (const style of tokens.type.groups.flatMap((group) => group.styles)) assert.match(style.name, NAME);
});

test("every token and every type role says what it is for", () => {
  const styles = tokens.type.groups.flatMap((group) => group.styles);
  assert.equal(styles.length, 11, "the eleven type roles");
  for (const entry of [...flat, ...styles]) {
    assert.ok(entry.usage?.trim().length > 20, `${entry.name} has no usage note`);
    assert.ok(entry.usage.length <= 1000, `${entry.name}'s usage note is over the page's cap`);
    assert.match(entry.usage, /Web: `--[\w-]+`\./, `${entry.name} doesn't name its CSS variable`);
  }
});

test("every colour is in a form the page reads", () => {
  for (const token of tokens.color.tokens) {
    assert.equal(typeof token.value, "string", token.name);
    assert.match(token.value, COLOUR, `${token.name}: ${token.value}`);
  }
});

test("lengths and type are in the page's grammar", () => {
  for (const token of [...tokens.spacing.tokens, ...tokens.radius.tokens, ...tokens.size.tokens]) {
    assert.match(token.value, /^(0|\d+(\.\d+)?px)$/, `${token.name}: ${token.value}`);
  }
  for (const style of tokens.type.groups[0].styles) {
    assert.match(style.fontSize, /^\d+px$/);
    assert.match(style.lineHeight, /^\d+px$/);
    assert.ok(style.fontWeight >= 1 && style.fontWeight <= 1000);
  }
  assert.equal(tokens.type.fonts, undefined, "Figtree is hosted, so the page gets no font files");
  assert.doesNotMatch(tokens.type.families.sans, /[;{}<>\\()]/);
});

test("the first page says it was generated, and from where", () => {
  const readme = read("project/README.md");
  assert.match(
    readme,
    /^# Frapp design system\n\nGenerated from the repo on \d{4}-\d{2}-\d{2} \(commit [0-9a-f]{7,}\) by `npm run design-system:page`\./,
  );
  assert.match(readme, /an edit made on this page is lost at the next run/);
  assert.match(readme, /\| Topic \| Its one home \|/, "the table from brand-identity.md § 4");
  assert.match(read("project/components/Cover/preview.html"), /Generated from the repo on \d{4}-\d{2}-\d{2}/);
});

test("no link points at a path that only exists in the repo", () => {
  for (const path of files.filter((file) => file.endsWith(".md"))) {
    const relative = [...read(path).matchAll(/\]\(([^)\s]+)\)/g)]
      .map((match) => match[1])
      .filter((target) => !/^(https?:|mailto:|data:|#)/.test(target));
    assert.deepEqual(relative, [], `${path} links to ${relative.join(", ")}`);
  }
});

test("nothing the script writes itself says Signet", () => {
  // A copy of a repo page may say it (tokens.md's first rule is that no token
  // does); what the script authors must not.
  const authored = files.filter(
    (file) => !/^project\/\d-(principles|rulings|tokens-guide|components-guide)\.md$/.test(file) && !/\/README\.md$/.test(file),
  );
  assert.ok(authored.includes("project/tokens.json") && authored.includes("project/components/Cover/preview.html"));
  for (const path of authored) assert.doesNotMatch(read(path), /signet/i, path);
});

test("every preview opens with the card marker, and the cover stands alone", () => {
  const previews = files.filter((file) => file.endsWith("/preview.html"));
  assert.ok(previews.length >= 1);
  for (const path of previews) assert.match(read(path), /^<!-- @dsCard( group="[^"]+")? height=\d+ -->\n/, path);
  // cover.md: a README beside the cover makes it an ordinary component.
  assert.ok(!files.includes("project/components/Cover/README.md"));
  for (const path of files.filter((file) => /^project\/components\/[^/]+\/README\.md$/.test(file))) {
    assert.ok(files.includes(path.replace("README.md", "preview.html")), `${path} has no preview beside it`);
  }
});

test("the index is written only when asked for", async () => {
  const index = JSON.parse(read("project/design-system.json"));
  assert.equal(index.v, 3);
  assert.equal(index.layout, "files");
  assert.equal(index.createdOnFiles.v, 1);
  assert.equal(index.title, "Frapp design system");
  assert.deepEqual(index.libraries, []);

  const again = await generate(["--out", out]);
  assert.ok(!again.files.includes("project/design-system.json"), "a later run must not replace the live index");
  assert.ok(Array.isArray(warnings));
});
