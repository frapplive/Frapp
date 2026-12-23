import { SUGGESTION_WORDS as WORDS } from "@repo/validation";
import { describe, expect, it } from "vitest";
import {
  suggestionByline,
  suggestionChapterBars,
  suggestionCommentMenu,
  suggestionFaces,
  suggestionLabel,
  suggestionMenu,
  suggestionsEmptyLine,
  suggestionUpvoters,
  suggestionViews,
  suggestionWhen,
  suggestionWho,
  withUpvote,
} from "./suggestions-board";
import {
  suggestionCommentFixture,
  suggestionFixture,
  suggestionPersonFixture,
  SUGGESTION_VIEWER,
} from "./suggestion-fixtures";

const NOW = new Date(2026, 11, 4, 12);
const devin = suggestionPersonFixture("devin", "Devin Okafor");
const tess = suggestionPersonFixture("tess", "Tess Vaughn");

describe("who a suggestion is from (#8869)", () => {
  it("never names someone at another chapter", () => {
    expect(suggestionWho(suggestionFixture("1"))).toBe("Another chapter");
  });

  it("names your own chapter's, says You for yours, and Frapp for the team's", () => {
    expect(suggestionWho({ mine: false, author: devin })).toBe("Devin Okafor");
    expect(suggestionWho({ mine: true, author: SUGGESTION_VIEWER })).toBe(
      "You",
    );
    expect(
      suggestionWho(
        suggestionCommentFixture("c", { from_team: true, mine: true }),
      ),
    ).toBe("Frapp");
  });

  it("gives Frapp's team the chapter beside the name", () => {
    expect(
      suggestionWho({
        mine: false,
        author: { ...devin, chapter_name: "Lakeview" },
      }),
    ).toBe("Devin Okafor, Lakeview");
  });
});

describe("a row's words", () => {
  const at = (day: number, hour = 9) =>
    new Date(2026, 11, day, hour).toISOString();

  it("says today, not a time, for one posted today", () => {
    const card = suggestionFixture("1", { created_at: at(4) });
    expect(suggestionByline(card, NOW)).toBe("Another chapter · today");
  });

  it("says when it was edited beside when it was posted", () => {
    const card = suggestionFixture("1", { created_at: at(4) });
    expect(suggestionWhen(card, NOW)).not.toContain("Edited");
    // One piece, so a narrow pane never breaks a time across lines.
    expect(suggestionWhen(card, NOW)).not.toMatch(/ /);
    expect(suggestionWhen({ ...card, edited_at: at(4, 10) }, NOW)).toMatch(
      / · Edited$/,
    );
  });

  it("reads out what has come of it", () => {
    const card = suggestionFixture("1", {
      title: "Carpool list",
      created_at: at(4),
      upvotes: 1,
      comments: 2,
      state: "building",
      answered: true,
    });
    expect(suggestionLabel(card, NOW)).toBe(
      "Carpool list. Another chapter · today. 1 upvote. 2 comments. Building. Frapp answered",
    );
  });
});

describe("your chapter's upvoters", () => {
  const card = suggestionFixture("1", {
    upvoted: true,
    own_chapter_upvotes: 12,
    own_chapter_upvoters: [SUGGESTION_VIEWER, devin, tess],
  });

  it("names three and counts the rest", () => {
    expect(suggestionUpvoters(card, "Northfield", "me")).toBe(
      "You, Devin, Tess and 9 more in Northfield",
    );
    expect(suggestionFaces(card).more).toBe(9);
  });

  it("is You alone, and nothing when nobody has", () => {
    expect(
      suggestionUpvoters(
        {
          ...card,
          own_chapter_upvotes: 1,
          own_chapter_upvoters: [SUGGESTION_VIEWER],
        },
        "Northfield",
        "me",
      ),
    ).toBe("You");
    expect(
      suggestionUpvoters(suggestionFixture("2"), "Northfield", "me"),
    ).toBeNull();
  });

  it("never calls somebody else You, when yours came from another chapter", () => {
    const elsewhere = {
      ...card,
      own_chapter_upvotes: 1,
      own_chapter_upvoters: [devin],
    };
    expect(suggestionUpvoters(elsewhere, "Northfield", "me")).toBe(
      "Devin in Northfield",
    );
  });
});

describe("the views", () => {
  it("keeps Unanswered, and its count, to Frapp's team", () => {
    expect(suggestionViews(false, null).map(({ value }) => value)).toEqual([
      "top",
      "new",
      "yours",
    ]);
    expect(suggestionViews(true, 4)[0]).toEqual({
      value: "unanswered",
      label: "Unanswered",
      count: 4,
    });
    expect(suggestionViews(true, 0)[0]).not.toHaveProperty("count");
  });

  it("says what each empty list is empty of", () => {
    expect(suggestionsEmptyLine("top", "")).toBe(WORDS.none);
    expect(suggestionsEmptyLine("yours", "")).toBe(WORDS.noneYours);
    expect(suggestionsEmptyLine("unanswered", "")).toBe(WORDS.noneUnanswered);
    expect(suggestionsEmptyLine("yours", "zebra")).toBe(
      WORDS.noneFound("zebra"),
    );
  });
});

describe("what a menu holds", () => {
  it("lets you change only your own, and report or block only others'", () => {
    expect(suggestionMenu({ mine: true, state: "open" }, false)).toEqual([
      "edit",
      "copyLink",
      "separator",
      "delete",
    ]);
    expect(suggestionMenu({ mine: false, state: "open" }, false)).toEqual([
      "copyLink",
      "separator",
      "block",
      "report",
    ]);
  });

  it("offers Frapp's team every state but the one it is in", () => {
    const states = ["building", "built", "reopen", "close"];
    const offered = (state: "open" | "building" | "built" | "closed") =>
      suggestionMenu({ mine: false, state }, true).filter((action) =>
        states.includes(action),
      );
    expect(offered("open")).toEqual(["building", "built", "close"]);
    expect(offered("building")).toEqual(["built", "reopen", "close"]);
    expect(offered("built")).toEqual(["building", "reopen", "close"]);
    expect(offered("closed")).toEqual(["building", "built", "reopen"]);
  });

  it("has the team remove what isn't theirs, never block or report it", () => {
    const menu = suggestionMenu({ mine: false, state: "open" }, true);
    expect(menu).toContain("remove");
    expect(menu).not.toContain("block");
    expect(menu).not.toContain("report");
    expect(menu).not.toContain("delete");
  });

  it("only copies Frapp's answer, for a member", () => {
    const answer = { mine: false, from_team: true };
    expect(suggestionCommentMenu(answer, false)).toEqual(["copyText"]);
    expect(suggestionCommentMenu(answer, true)).toContain("remove");
    expect(
      suggestionCommentMenu({ mine: false, from_team: false }, false),
    ).toEqual(["copyText", "separator", "block", "report"]);
    expect(
      suggestionCommentMenu({ mine: true, from_team: false }, false),
    ).toEqual(["copyText", "separator", "delete"]);
  });
});

describe("an upvote before the server answers", () => {
  const card = suggestionFixture("1", {
    upvotes: 5,
    own_chapter_upvotes: 1,
    own_chapter_upvoters: [devin],
  });

  it("counts yours and puts you first, and takes both back", () => {
    const on = withUpvote(card, true, SUGGESTION_VIEWER);
    expect(on).toMatchObject({
      upvoted: true,
      upvotes: 6,
      own_chapter_upvotes: 2,
      own_chapter_upvoters: [SUGGESTION_VIEWER, devin],
    });
    expect(withUpvote(on, false, SUGGESTION_VIEWER)).toEqual(card);
  });

  it("takes back one given from another chapter without touching this one's", () => {
    const elsewhere = { ...card, upvoted: true };
    expect(withUpvote(elsewhere, false, SUGGESTION_VIEWER)).toEqual({
      ...card,
      upvotes: 4,
    });
  });

  it("does nothing when it is already so", () => {
    expect(withUpvote(card, false, SUGGESTION_VIEWER)).toBe(card);
  });
});

describe("upvotes by chapter", () => {
  const chapters = [8, 4, 2, 1, 1, 1].map((upvotes, at) => ({
    name: `Chapter ${at}`,
    upvotes,
  }));
  const suggestion = suggestionFixture("1", { chapters });

  it("draws four against the largest, then all", () => {
    const first = suggestionChapterBars(suggestion, false);
    expect(first.bars.map(({ share }) => share)).toEqual([1, 0.5, 0.25, 0.125]);
    expect(first.more).toBe(2);
    expect(suggestionChapterBars(suggestion, true)).toMatchObject({ more: 0 });
    expect(suggestionChapterBars(suggestion, true).bars).toHaveLength(6);
  });

  it("is nothing for a member", () => {
    expect(suggestionChapterBars(suggestionFixture("2"), false)).toEqual({
      bars: [],
      more: 0,
    });
  });
});
