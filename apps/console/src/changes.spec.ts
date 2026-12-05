import { describe, expect, it } from "vitest";

import { AREAS, areasForPage, areasForTool, parseAreas } from "./changes.js";
import { createGithub } from "./github.js";
import { SECTIONS } from "./http/pages.js";
import { TOOLS } from "./tools.js";

describe("what changes reach which pages", () => {
  it("names what every tool that writes changes, so a new one is thought about rather than refreshing everything", () => {
    const unnamed = TOOLS.filter((tool) => tool.writes && areasForTool(tool.name) === AREAS).map((tool) => tool.name);
    expect(unnamed).toEqual([]);
    // One it does not know still reaches every page.
    expect(areasForTool("a_tool_from_tomorrow")).toEqual(AREAS);
  });

  it("gives every section's pages something to listen to", () => {
    for (const section of SECTIONS) expect(areasForPage(section.path).length, section.path).toBeGreaterThan(0);
    expect(areasForPage("/agents")).toContain("agents");
    expect(areasForPage("/issues")).toEqual(expect.arrayContaining(["issues", "pulls"]));
  });

  it("says when a read of Health has landed, so a page shown the answer before it can fetch itself again", async () => {
    let landed = 0;
    const github = createGithub({ fetchImpl: (async () => new Response("", { status: 500 })) as typeof fetch, loaded: () => (landed += 1) });
    await github.health();
    expect(landed).toBe(1);
    // A fresh answer is kept, and nothing new has landed.
    await github.health();
    expect(landed).toBe(1);
  });

  it("reads the areas a page asks for, and drops words it does not know", () => {
    expect(parseAreas("agents,pulls,nonsense, issues")).toEqual(["agents", "issues", "pulls"]);
    expect(parseAreas(null)).toEqual([]);
  });
});
