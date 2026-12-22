import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { HelpSearch, loadHelpPages } from "../../../apps/api/src/application/services/ask/agent/tools-help/help-pages.ts";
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

// Frapp Intelligence answers "how do I" from these same pages (its
// `search_help` tool), by the words in them. A page that stops being found
// for a question here needs the member's word back in its title or description.
describe("Frapp Intelligence's search of the help pages", () => {
  const helpPages = loadHelpPages(HELP);

  it("reads every page as the plain words a reader sees", () => {
    assert.deepEqual(helpPages.map(({ path }) => path).sort(), pages);
    for (const page of helpPages) {
      assert.ok(page.title && page.description && page.text, `${page.path} needs a quoted title, a quoted description and a body`);
      // An answer's citation is matched word for word, so no markup is left in.
      assert.doesNotMatch(page.text, /\*\*|`|\]\(|<\/?[A-Z]|^#/m, page.path);
    }
  });

  it("ships the pages in the API's image, where the tool reads them", () => {
    // Without them the server still starts, and every how-to question fails.
    const image = readFileSync(join(REPO, "apps/api/Dockerfile"), "utf8").split(/^FROM /m).at(-1);
    assert.match(image, /^COPY .*\bhelp\/ \.\/help\/$/m);
  });

  it("finds the right page for what members ask", () => {
    const search = new HelpSearch(helpPages);
    const missed = Object.entries({
      "how do I turn off notifications": "start/notifications",
      "ask to be excused from a required event": "members/calendar",
      "invite new members to the chapter": "officers/invite",
      "import our Discord server": "officers/discord",
      "does the AI read my direct messages": "trust/what-frapp-intelligence-reads",
      "how do I check in to an event": "members/check-in",
      "make a poll": "members/plus-menu",
      "give someone an officer role": "officers/roles",
      "assign a task to the whole pledge class": "officers/tasks",
      "what can grads see": "grads/access",
      "delete my account": "start/account",
      "sign in code never arrived": "start/sign-in",
      "who can see a private channel": "officers/channel-access",
      "add my events to google calendar": "officers/linked-apps",
      "how do I log in": "start/sign-in",
      "where are the bylaws": "members/documents",
      "promote someone to treasurer": "officers/roles",
      "who can see my DMs": "trust/privacy",
      "set up my chapter": "officers/start-a-chapter",
      "remove a member who dropped": "officers/invite",
      "something is broken": "trust/contact",
    }).filter(([question, path]) => !search.find(question, 4).some((page) => page.path === path));
    assert.deepEqual(missed, []);
  });
});
