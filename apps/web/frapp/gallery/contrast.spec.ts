import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AA_NORMAL } from "@repo/color";
import {
  CONTRAST_EXEMPT,
  CONTRAST_PAIRS,
  pairRatio,
  type ContrastPair,
} from "./contrast-pairs";

/**
 * #6445's contrast box: every text-on-surface pair the gallery shows clears
 * 4.5:1, measured. The pairs are the list the gallery itself draws
 * (`contrast-pairs.ts`), each a text colour over a stack of surfaces
 * composited the way the browser does it.
 *
 * A list can go stale, so the second half reads the components: every text
 * colour a class in `frapp/ui` or the gallery names must be one this list
 * measures, or one it exempts with its reason. A new `fr:text-<colour>` with
 * no measured pair fails here until it has one.
 */
const label = (pair: ContrastPair) =>
  `${pair.what}: ${pair.textToken} on ${pair.on}`;

describe("every text-on-surface pair in the gallery clears 4.5:1", () => {
  it("has pairs to measure", () => {
    expect(CONTRAST_PAIRS.length).toBeGreaterThan(40);
  });

  it.each(CONTRAST_PAIRS.map((pair) => [label(pair), pair] as const))(
    "%s",
    (_, pair) => {
      expect(pairRatio(pair)).toBeGreaterThanOrEqual(AA_NORMAL);
    },
  );
});

/** The type roles share the `text-` prefix with the colours; these are sizes. */
const TYPE_ROLES = new Set([
  "timer",
  "display-stage",
  "display-large",
  "display",
  "display-small",
  "heading",
  "hour",
  "hour-large",
  "title",
  "answer",
  "body-large",
  "body",
  "label",
  "meta",
  "small",
  "caption",
]);
/** Alignment and wrapping utilities that also start `text-`. */
const TEXT_LAYOUT =
  /^(left|right|center|justify|start|end|wrap|nowrap|balance|pretty|ellipsis|clip)$/;

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(file);
    return /\.tsx?$/.test(entry.name) && !/\.spec\.tsx?$/.test(entry.name)
      ? [file]
      : [];
  });
}

function textColoursUsed(): Map<string, string> {
  const used = new Map<string, string>();
  for (const file of sources(path.resolve(__dirname, ".."))) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(
      /fr:(?:[\w\-[\]=&>*]+:)*text-([a-z0-9-]+)/g,
    )) {
      const name = match[1] ?? "";
      if (TYPE_ROLES.has(name) || TEXT_LAYOUT.test(name)) continue;
      if (!used.has(name)) used.set(name, path.basename(file));
    }
  }
  return used;
}

describe("every text colour a component uses is measured", () => {
  const measured = new Set<string>(
    CONTRAST_PAIRS.map((pair) =>
      // A face's letters are painted from the member's tint, not a class.
      pair.textToken === "on-face" ? "on-face" : pair.textToken,
    ),
  );
  const used = textColoursUsed();

  it("finds the components' text colours", () => {
    expect(used.size).toBeGreaterThan(5);
    expect(used.has("text")).toBe(true);
  });

  it.each([...used])("fr:text-%s (first in %s)", (name) => {
    const known = measured.has(name) || name in CONTRAST_EXEMPT;
    expect(
      known,
      `fr:text-${name} is drawn but no pair in contrast-pairs.ts measures it. ` +
        "Add the pair it is read on, or exempt it with its reason.",
    ).toBe(true);
  });

  it.each(Object.keys(CONTRAST_EXEMPT))(
    "the exempt colour %s is still used",
    (name) => {
      expect(used.has(name)).toBe(true);
    },
  );
});

/**
 * #6679: the sidebar's section headings sit on glass over the wash, where
 * `text-faint` measured 4.18 to 4.43. The colour the heading's class draws
 * is read from the component, so a heading put back in a colour no glass
 * pair measures fails here.
 */
describe("the sidebar's section headings are measured where they sit", () => {
  const source = readFileSync(
    path.resolve(__dirname, "../shell/list-heading.tsx"),
    "utf8",
  );
  const classes =
    /const LIST_HEADING_CLASS =\s*"([^"]+)"/.exec(source)?.[1] ?? "";
  // Its resting colour: a bare `fr:text-<name>` that is neither a type role
  // nor alignment (the hover colour carries a variant prefix).
  const drawn = classes
    .split(/\s+/)
    .map((name) => /^fr:text-([a-z0-9-]+)$/.exec(name)?.[1])
    .find(
      (name): name is string =>
        !!name && !TYPE_ROLES.has(name) && !TEXT_LAYOUT.test(name),
    );

  it("finds the heading's colour", () => {
    expect(drawn).toBeTruthy();
  });

  it("measures that colour on glass over the wash", () => {
    const onGlass = CONTRAST_PAIRS.filter(
      (pair) =>
        pair.on === "glass, over the wash" &&
        pair.textToken === drawn &&
        pair.what.includes("section heading"),
    );
    expect(onGlass.length).toBeGreaterThan(0);
  });
});
