import { describe, expect, it } from "vitest";

import { announce, AREAS, areasForPage, areasForTool, CHANGES_TOPIC, listsForTool, onAnnounce, parseAreas, parseFacts, type Change } from "./changes.js";
import { createGithub } from "./github.js";
import { createLive } from "./live.js";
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

  it("names the facts a write changed: a comment's item and the lists its row is on, not Agents; a delivery's every item (#7186)", () => {
    const heard: Change[] = [];
    const live = createLive();
    const stop = onAnnounce(live, (change) => heard.push(change));
    const sent: Change[] = [];
    live.publish = <T,>(topic: string, change: T) => void (topic === CHANGES_TOPIC && sent.push(change as Change));
    for (const tool of ["add_comment", "set_state", "post_note"]) announce(live, areasForTool(tool), 7, listsForTool(tool));
    announce(live, ["issues", "pulls"]);
    // Comments read in from GitHub: the item alone.
    announce(live, ["talk"], 7, []);
    // A GitHub delivery that read several items again: each once; the server pages are told no one item.
    announce(live, ["issues", "pulls"], [5, 9, 5]);
    stop();
    expect(heard.map((change) => change.facts)).toEqual([
      ["issues", "pulls", "issue:7"],
      ["issues", "pulls", "agents", "issue:7"],
      ["talk", "agents", "issue:7"],
      ["issues", "pulls"],
      ["issue:7"],
      ["issues", "pulls", "issue:5", "issue:9"],
    ]);
    expect(heard[5]).not.toHaveProperty("issue");
    // The server pages still hear a comment's areas until they go.
    expect(heard[0]).toMatchObject({ areas: ["issues", "pulls", "agents"], issue: 7 });
    expect(sent).toEqual(heard);
    // A comment moves its row (its count and when it changed), on no Agents read; every other tool moves all its areas.
    expect(listsForTool("add_comment")).toEqual(["issues", "pulls"]);
    expect(listsForTool("set_state")).toEqual(areasForTool("set_state"));
    expect(listsForTool("a_tool_from_tomorrow")).toEqual(AREAS);
  });

  it("reads the facts a page asks for: known lists, then items once, and drops the rest", () => {
    expect(parseFacts("issue:7,agents,nonsense,issue:7,issue:0,issue:x, pulls")).toEqual(["agents", "pulls", "issue:7"]);
    expect(parseFacts(["issue:12"])).toEqual(["issue:12"]);
    expect(parseFacts(null)).toEqual([]);
  });

  it("reads the areas a page asks for, and drops words it does not know", () => {
    expect(parseAreas("agents,pulls,nonsense, issues")).toEqual(["agents", "issues", "pulls"]);
    expect(parseAreas(null)).toEqual([]);
  });
});
