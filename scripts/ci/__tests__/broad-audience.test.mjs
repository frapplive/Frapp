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

/** The component gallery draws made-up members for us, and never ships to one. */
const isGallery = (rel) => /\/gallery\//.test(rel);

for (const row of SURFACES) {
  // The site's sample scenes are being rewritten with its copy (#8818).
  const todo =
    row.surface === "landing"
      ? "two sample lines go with the site's new copy"
      : false;
  test(
    `the ${row.surface} copy never takes the reader for a brother`,
    { todo },
    () => {
      const files = surfaceFiles(row).filter(
        ({ rel }) => !NOT_OUR_WORDS.has(rel) && !isGallery(rel),
      );
      const problems = copyMatches(files, ASSUMES_THE_READER).map(
        ({ rel, line, match }) =>
          `${rel}:${line} says "${match[0]}": say "member", or the chapter's own word`,
      );
      assert.deepEqual(problems, []);
    },
  );
}

test("a listed file still needs its exception", () => {
  const files = SURFACES.flatMap(surfaceFiles).filter(({ rel }) =>
    NOT_OUR_WORDS.has(rel),
  );
  const used = new Set(
    copyMatches(files, ASSUMES_THE_READER).map(({ rel }) => rel),
  );
  assert.deepEqual(
    [...NOT_OUR_WORDS.keys()].filter((rel) => !used.has(rel)),
    [],
  );
});
