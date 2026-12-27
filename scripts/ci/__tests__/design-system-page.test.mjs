import { strict as assert } from "node:assert";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";

import { tokens as source } from "../../../packages/theme/src/tokens.ts";
import { generate } from "../../design-system-page.mjs";

/**
 * Holds `npm run design-system:page` (scripts/design-system-page.mjs, #6448)
 * to what the Design System artifact type can read, and to the token source:
 *
 * - every key of every group `packages/theme/src/tokens.ts` exports is on the
 *   page, in `tokens.json` or on the motion, glass and wash page, and a group
 *   the generator has not been taught to place stops the run;
 * - every token says what it is for in words before it names its variable,
 *   and every variable it names is one `packages/theme/src/frapp.css` defines;
 * - the spacing scale reads in number order;
 * - a run never empties a `project/` folder it did not write.
 *
 * The grammar asserted here is the type's own (`artifact-type/reference/format.md`
 * on the artifact, read 2026-12-01): a token's name, the colour forms it
 * reads, and that every family but `type` shares one namespace.
 *
 * Not held here: that a note describes its token well. A token with no
 * comment of its own in `tokens.ts` is shown under another's, and the run
 * warns with its name.
 */

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const cssVars = new Set(
  [...readFileSync(join(REPO, "packages/theme/src/frapp.css"), "utf8").matchAll(/^\s*(--[\w-]+):/gm)].map((match) => match[1]),
);
const kebab = (key) => String(key).replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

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
    ["color", "spacing", "radius", "shadow", "size", "symbol", "phone", "paper", "layout", "weight", "layer", "opacity"],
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

test("every token and every type role says what it is for, then names a variable the stylesheet defines", () => {
  const styles = tokens.type.groups.flatMap((group) => group.styles);
  for (const entry of [...flat, ...styles]) {
    assert.ok(entry.usage.length <= 1000, `${entry.name}'s usage note is over the page's cap`);
    const [words, ...rest] = entry.usage.split(" Web: ");
    assert.equal(rest.length, 1, `${entry.name} doesn't name its CSS variable`);
    // The words before the variable are the note. A run that lost the
    // comments in tokens.ts would leave this empty and still name a variable.
    assert.ok(/[A-Za-z]{2}/.test(words) && !words.startsWith("Web:"), `${entry.name} has no note: "${entry.usage}"`);
    const named = [...entry.usage.matchAll(/`(--[\w-]+)`/g)].map((match) => match[1]);
    assert.ok(named.length >= 1, `${entry.name} doesn't name its CSS variable`);
    for (const variable of named) assert.ok(cssVars.has(variable), `${entry.name} names ${variable}, which frapp.css doesn't define`);
  }
});

test("every key of every token group is on the page", () => {
  const names = new Set(flat.map((token) => token.name));
  const styles = new Set(tokens.type.groups.flatMap((group) => group.styles).map((style) => style.name));
  const page = read("project/4-motion-glass-wash.md");
  const has = (name) => assert.ok(names.has(name), `${name} is missing from tokens.json`);
  const onPage = (cell) => assert.ok(page.includes(`| \`${cell}\` |`), `${cell} is missing from the motion, glass and wash page`);
  // One line per group the source exports: a new group has no line here, and
  // the last assertion fails until it has one.
  const placed = {
    color: (key) => has(kebab(key)),
    accent: (key) => has(`accent-${kebab(key)}`),
    eventTypeColor: (key) => has(`event-${kebab(key)}`),
    faceTint: (key) => [`face-${Number(key) + 1}`, `on-face-${Number(key) + 1}`].forEach(has),
    glass: (key) => onPage(`glass.${key}`),
    wash: (key) => onPage(`wash.${key}`),
    space: (key) => has(`space-${key}`),
    size: (key) => has(`size-${kebab(key)}`),
    radius: (key) => has(`radius-${kebab(key)}`),
    container: (key) => has(`container-${kebab(key)}`),
    fontWeight: (key) => has(`weight-${kebab(key)}`),
    type: (key) => assert.ok(styles.has(kebab(key)), `the ${key} type role is missing`),
    shadow: (key) => has(`shadow-${kebab(key)}`),
    layer: (key) => has(`layer-${kebab(key)}`),
    opacity: (key) => has(`opacity-${kebab(key)}`),
    motion: (key) => onPage(key),
    curve: (key) => onPage(key),
    timing: (key) => onPage(`timing.${key}`),
    float: (key) => onPage(`float.${key}`),
    scrollbar: (key) => onPage(`scrollbar.${key}`),
    house: (key) => onPage(`house.${key}`),
    typingDots: (key) => onPage(`typingDots.${key}`),
    crestBreath: (key) => onPage(`crestBreath.${key}`),
    askLight: (key) => onPage(`askLight.${key}`),
    emptyPiece: (key) => onPage(`emptyPiece.${key}`),
  };
  for (const [group, value] of Object.entries(source)) {
    if (group === "fontFamily") {
      assert.ok(tokens.type.families.sans.includes(value), "the typeface is missing");
      continue;
    }
    if (group === "monoFontFamily") {
      assert.equal(tokens.type.families.mono, value, "the monospace stack is missing");
      continue;
    }
    assert.ok(placed[group], `this test has no line for the ${group} group`);
    for (const key of Object.keys(value)) placed[group](key);
  }
  // The colours of the glass and the wash are tokens too, beside their rows.
  for (const name of ["chrome-glass", "chrome-glass-solid", "chrome-glass-edge"]) has(name);
  source.wash.base.forEach((_, i) => has(`wash-base-${i + 1}`));
  source.wash.blobs.forEach((_, i) => has(`wash-${i + 1}`));
});

test("a token group or key the generator has not been taught stops the run", async () => {
  const elsewhere = mkdtempSync(join(tmpdir(), "design-system-page-unknown-"));
  try {
    await assert.rejects(generate(["--out", elsewhere], { tokens: { ...source, border: { thin: 1 } } }), /a token group .*border/);
    await assert.rejects(
      generate(["--out", elsewhere], { tokens: { ...source, wash: { ...source.wash, blobSpread: 2 } } }),
      /a wash key .*blobSpread/,
    );
    await assert.rejects(
      generate(["--out", elsewhere], { tokens: { ...source, glass: { ...source.glass, tint: "#000000" } } }),
      /a glass key .*tint/,
    );
    assert.ok(!existsSync(join(elsewhere, "project")), "a refused run writes nothing");
  } finally {
    rmSync(elsewhere, { recursive: true, force: true });
  }
});

test("the spacing scale reads in number order", () => {
  const steps = tokens.spacing.tokens.map((token) => Number(token.name.replace("space-", "")));
  assert.equal(steps.length, Object.keys(source.space).length);
  assert.deepEqual(steps, [...steps].sort((a, b) => a - b));
  const sizes = tokens.spacing.tokens.map((token) => parseFloat(token.value));
  assert.deepEqual(sizes, [...sizes].sort((a, b) => a - b));
});

test("a run never empties a project folder it did not write", async () => {
  const theirs = mkdtempSync(join(tmpdir(), "design-system-page-theirs-"));
  try {
    mkdirSync(join(theirs, "project"));
    writeFileSync(join(theirs, "project", "notes.txt"), "not the generator's");
    await assert.rejects(generate(["--out", theirs]), /did not write/);
    assert.equal(readFileSync(join(theirs, "project", "notes.txt"), "utf8"), "not the generator's");
    assert.ok(!existsSync(join(theirs, "project", "tokens.json")));
    // An empty project/ is nobody's work, and a folder the script wrote is its own.
    rmSync(join(theirs, "project", "notes.txt"));
    await generate(["--out", theirs]);
    assert.ok(existsSync(join(theirs, "project", "tokens.json")));
    await generate(["--out", theirs]);
  } finally {
    rmSync(theirs, { recursive: true, force: true });
  }
});

test("a flag with no value is a usage error", async () => {
  await assert.rejects(generate(["--out"]), /--out needs a value/);
  await assert.rejects(generate(["--captures", "--new-index"]), /--captures needs a value/);
  await assert.rejects(generate(["--nope"]), /Unknown argument: --nope/);
});

test("the motion, glass and wash page keeps its blocks apart and leaves no cell empty", () => {
  const page = read("project/4-motion-glass-wash.md");
  assert.match(page, /lost at the next run\.\n\nThe tokens in /, "a blank line after the generated-on line");
  assert.match(page, /\n\n- `micro`: [^\n]+\n- `standard`: /, "the motion classes are a list");
  for (const row of page.split("\n").filter((line) => line.startsWith("| `"))) {
    for (const cell of row.split(" | ")) assert.ok(cell.replace(/\|/g, "").trim() !== "", `an empty cell in: ${row}`);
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
  assert.doesNotMatch(tokens.type.families.mono, /[;{}<>\\()]/);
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
    (file) => !/^project\/\d-(rulebook|rulings|tokens-guide|components-guide)\.md$/.test(file) && !/\/README\.md$/.test(file),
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
