import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

import * as opsDocs from "../lib/ops-docs.mjs";
import { REPO_ROOT } from "./helpers/repo-root.mjs";

const { privateDocUrl, ...pages } = opsDocs;

test("every page a script names is a page path in the private docs", () => {
  assert.ok(Object.keys(pages).length >= 5, "expected the ops-docs constants to be exported");
  for (const [name, page] of Object.entries(pages)) {
    assert.match(page, /^frapp-internal(?:\/[a-z0-9-]+)+\.mdx$/, name);
  }
});

test("privateDocUrl links the page in the private repository", () => {
  assert.equal(
    privateDocUrl("frapp-internal/alerts/who-gets-paged.mdx"),
    "https://github.com/frapplive/frapp-internal/blob/main/alerts/who-gets-paged.mdx",
  );
});

// The runbooks moved out in #8563. A path to one of the old folders reads as a
// file here and opens nothing.
test("nothing points at the docs folders that moved to the private repository", () => {
  let hits = "";
  try {
    hits = execFileSync(
      "git",
      [
        "grep",
        "-nE",
        "docs/(ops|security|mobile)/|\\.\\./(ops|security)/|guides/(developer-console|console-hub)\\.md",
        "--",
        ".",
        ":!supabase/migrations",
        // A native input, compared whole with the shipped builds: a changed comment
        // would need a new store version. Fix its two paths with the next expo.version bump.
        ":!apps/mobile/app.config.js",
        ":!scripts/ci/__tests__/ops-docs.test.mjs",
      ],
      { cwd: REPO_ROOT, encoding: "utf8" },
    );
  } catch (err) {
    if (err.status !== 1) throw err; // 1 is git grep's "no match"
  }
  assert.equal(hits, "", "name the page in frapp-internal instead, as `frapp-internal/<page>.mdx`");
});
