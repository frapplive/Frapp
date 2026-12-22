import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { REPO } from "./helpers/source-reads.mjs";

// The public help site (#8559). Mintlify builds `help/` and nothing here runs
// its build, so these are the two breaks it would publish without a word: a
// page nobody can find because `docs.json` doesn't list it, and a link to a
// page that isn't there.

const HELP = join(REPO, "help");
const pages = readdirSync(HELP, { recursive: true })
  .map(String)
  .filter((file) => file.endsWith(".mdx"))
  .map((file) => file.replaceAll("\\", "/").replace(/\.mdx$/, ""))
  .sort();

/** Every page `docs.json` lists, however deep its group is. */
const listed = (node) => (typeof node === "string" ? [node] : (node.pages ?? node.groups ?? []).flatMap(listed));

describe("the help site", () => {
  it("docs.json lists every page once, and no page that is missing", () => {
    const { navigation } = JSON.parse(readFileSync(join(HELP, "docs.json"), "utf8"));
    assert.deepEqual(listed(navigation).sort(), pages);
  });

  it("every link to another help page or image reaches one", () => {
    const broken = [];
    for (const page of ["docs.json", ...pages.map((name) => `${name}.mdx`)]) {
      const text = readFileSync(join(HELP, page), "utf8");
      // Markdown links, `href` and `src`, and the quoted paths in docs.json.
      for (const [, target] of text.matchAll(/(?:\]\(|(?:href|src)="|": ")(\/[^)"#\s]*)/g)) {
        const path = target.slice(1);
        const isFile = /\.(?!mdx?$)\w+$/.test(path) && existsSync(join(HELP, path));
        if (!isFile && !pages.includes(path)) broken.push(`${page} links to ${target}`);
      }
    }
    assert.deepEqual(broken, [], "write the link as /folder/page, with no /help in front and no .mdx");
  });
});
