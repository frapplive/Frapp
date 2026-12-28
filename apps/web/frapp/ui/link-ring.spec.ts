import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { namesWearing, tagAt } from "./source-classes";

/**
 * Every link the new web tree draws shows the keyboard where it is: its
 * opening tag names a ring of `@repo/ui/web/focus`, or something its file or
 * its component makes that carries one. A link kept from the keyboard needs
 * none. This reads the source, as `reach.spec.ts` does.
 */
const RINGS = [
  "FOCUS_CLASS",
  "FOCUS_INSIDE_CLASS",
  "FOCUS_ON_PAPER_CLASS",
  "FOCUS_ON_END_CLASS",
  // These carry one: a row on the target that covers it, and a menu's row.
  "ROW_TARGET_CLASS",
  "menuRowClass",
];

/** Links with no ring, by file and a word their tag carries, and why. */
const WITHOUT_RING: { file: string; marker: string; why: string }[] = [
  {
    file: "shell/sidebar.tsx",
    marker: "usePlaceLink(",
    why: "worn from where it is drawn: `PlaceLink` takes the row's classes",
  },
];

/** What a component makes inside its body that carries a ring. */
function madeInside(source: string, rings: readonly string[]): string[] {
  const names: string[] = [];
  for (const [, name, body] of source.matchAll(
    /\n +const (\w+) = ([\s\S]*?;)(?=\n)/g,
  )) {
    const known = new RegExp(`\\b(${[...rings, ...names].join("|")})\\b`);
    if (known.test(body!)) names.push(name!);
  }
  return names;
}

const ROOTS = [
  join(__dirname, ".."),
  join(__dirname, "../../../../packages/ui/src"),
];
const files = ROOTS.flatMap((root) =>
  readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".tsx") && !/\.(spec|phone)\./.test(name))
    .map((name) => ({ name, source: readFileSync(join(root, name), "utf8") })),
);
const linksOf = (source: string) =>
  [...source.matchAll(/<(?:Link|a)(?=\s)/g)].map((match) =>
    tagAt(source, match.index),
  );

describe("every link in the new web tree has the keyboard's ring", () => {
  it("each names a ring, or is listed with its reason", () => {
    const bare = files.flatMap(({ name, source }) => {
      const rings = namesWearing(source, RINGS);
      const worn = new RegExp(
        `\\b(${[...rings, ...madeInside(source, rings)].join("|")})\\b`,
      );
      return linksOf(source)
        .filter((tag) => !worn.test(tag) && !tag.includes("tabIndex={-1}"))
        .filter(
          (tag) =>
            !WITHOUT_RING.some(
              ({ file, marker }) => name.endsWith(file) && tag.includes(marker),
            ),
        )
        .map((tag) => `${name}: ${tag}`);
    });
    expect(bare).toEqual([]);
  });

  it("finds the links it is meant to", () => {
    expect(
      files.flatMap(({ source }) => linksOf(source)).length,
    ).toBeGreaterThan(30);
  });
});
