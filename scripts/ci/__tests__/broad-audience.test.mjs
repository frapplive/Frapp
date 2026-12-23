// Frapp is for any chapter, so its own words never assume the reader is a
// brother (Paul, 2026-12-22, #8818: "Could be someone not new at all just
// signing in. Could be a sorority sister."). This fails shipped copy that
// calls people brothers, sisters or guys. "Member" is the neutral word; a
// chapter's own words come from `vocab()` in packages/org-archetypes.
//
// It holds only the words that are never right. What a list can't judge, such
// as copy that takes the reader for new, is in the UI rulebook.

import { test } from "node:test";
import assert from "node:assert/strict";

import { copyMatches } from "./helpers/copy-lines.mjs";
import { SURFACES, surfaceFiles } from "./helpers/shipped-surfaces.mjs";

const ASSUMES_THE_READER =
  /\b(?:brothers?|sisters?|brotherhood|sisterhood|frats?|guys|gentlemen|ladies)\b/gi;

/** Files where the word is not Frapp speaking to a reader, and why. */
const NOT_OUR_WORDS = new Map([
  [
    "packages/chat-core/src/emoji-data.ts",
    "the emoji's own names, searched by members",
  ],
  [
    "packages/validation/src/release-notes.ts",
    "the dated record of lines already shipped",
  ],
  [
    "apps/api/src/domain/utils/minutes-draft-review.ts",
    "reads the words members say in a meeting",
  ],
  [
    "apps/api/src/domain/utils/ai-chapter-words.ts",
    "the rule that tells the model not to say it",
  ],
]);

/**
 * Lines on the site that go with its new copy (#8818). Delete the entry with
 * the line: the last test fails while one is listed and gone.
 */
const WAITING_LINES = new Map([
  [
    "apps/landing/components/scenes/chat-scene.tsx",
    "3 guys coming to the bbq thursday",
  ],
  [
    "apps/landing/components/scenes/minutes-scene.tsx",
    "Three guys from the bbq want to come back.",
  ],
]);
const isWaiting = ({ rel, text }) =>
  WAITING_LINES.has(rel) && text.includes(WAITING_LINES.get(rel));

/** The component gallery draws made-up members for us, and never ships to one. */
const isGallery = (rel) => /\/gallery\//.test(rel);

for (const row of SURFACES) {
  test(`the ${row.surface} copy never takes the reader for a brother`, () => {
    const files = surfaceFiles(row).filter(
      ({ rel }) => !NOT_OUR_WORDS.has(rel) && !isGallery(rel),
    );
    const problems = copyMatches(files, ASSUMES_THE_READER)
      .filter((found) => !isWaiting(found))
      .map(
        ({ rel, line, match }) =>
          `${rel}:${line} says "${match[0]}": say "member", or the chapter's own word`,
      );
    assert.deepEqual(problems, []);
  });
}

test("a listed file or line still needs its exception", () => {
  const found = copyMatches(
    SURFACES.flatMap(surfaceFiles).filter(
      ({ rel }) => NOT_OUR_WORDS.has(rel) || WAITING_LINES.has(rel),
    ),
    ASSUMES_THE_READER,
  );
  const files = new Set(found.map(({ rel }) => rel));
  const lines = new Set(found.filter(isWaiting).map(({ rel }) => rel));
  assert.deepEqual(
    [
      ...[...NOT_OUR_WORDS.keys()].filter((rel) => !files.has(rel)),
      ...[...WAITING_LINES.keys()].filter((rel) => !lines.has(rel)),
    ],
    [],
  );
});
