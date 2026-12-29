import { describe, expect, it } from "vitest";
import {
  minutesRowTags,
  guessMeetingType,
  minutesDecided,
  minutesGist,
  minutesInShort,
  notesSaveStatusLine,
} from "./meeting-copy";

describe("guessMeetingType", () => {
  it("files a meeting by what its name says", () => {
    expect(guessMeetingType("Exec meeting")).toBe("exec");
    expect(guessMeetingType("E-board")).toBe("exec");
    expect(guessMeetingType("Cabinet")).toBe("exec");
    expect(guessMeetingType("Cabinetry workshop")).toBe("other");
    expect(guessMeetingType("Social committee")).toBe("committee");
    expect(guessMeetingType("Chapter meeting")).toBe("chapter");
    expect(guessMeetingType("Sunday GM")).toBe("chapter");
    expect(guessMeetingType("General meeting")).toBe("chapter");
    expect(guessMeetingType("General Body Meeting")).toBe("chapter");
    expect(guessMeetingType("GBM")).toBe("chapter");
  });

  it("leaves a name that says no type as Other, never Chapter", () => {
    expect(guessMeetingType("Ben Cunningham Meeting")).toBe("other");
    expect(guessMeetingType("Weekly meeting")).toBe("other");
    expect(guessMeetingType("")).toBe("other");
    expect(guessMeetingType("Team BM retro")).toBe("other");
  });
});

describe("minutesRowTags", () => {
  it("says where a draft stands once, then Recorded and the counts, in that order", () => {
    expect(
      minutesRowTags(
        {
          status: "draft",
          started: true,
          recorded: true,
          decision_count: 1,
          action_item_count: 2,
        },
        "Eli Park",
      ).map((tag) => tag.label),
    ).toEqual([
      "Eli Park is drafting",
      "Recorded",
      "1 decision",
      "2 action items",
    ]);
  });

  it("never says draft twice: an empty draft is Not started, one being recorded says who", () => {
    const empty = {
      status: "draft",
      started: false,
      recorded: false,
      decision_count: 0,
      action_item_count: 0,
    };
    expect(minutesRowTags(empty).map((tag) => tag.label)).toEqual([
      "Not started",
    ]);
    expect(
      minutesRowTags(
        { ...empty, recording_by: "user-w" },
        "Winston Hewitt",
      ).map((tag) => tag.label),
    ).toEqual(["Winston Hewitt is recording"]);
    expect(
      minutesRowTags({ ...empty, recording_by: "me" }).map((tag) => tag.label),
    ).toEqual(["Recording"]);
  });

  it("tags minutes with no meeting yet", () => {
    expect(
      minutesRowTags({
        status: "draft",
        event_id: null,
        started: true,
        recorded: false,
        decision_count: 0,
        action_item_count: 0,
      }).map((tag) => tag.label),
    ).toEqual(["Drafting", "No meeting"]);
  });

  it("leaves out what the minutes don't hold", () => {
    expect(
      minutesRowTags({
        status: "posted",
        recorded: false,
        decision_count: 0,
        action_item_count: 0,
      }),
    ).toEqual([]);
  });

  it("takes the TL;DR's first line, bullet off, as the gist", () => {
    expect(minutesGist("\n- Dues are due Friday.\n- Formal is set.")).toBe(
      "Dues are due Friday.",
    );
    expect(minutesGist("  ")).toBeNull();
  });
});

describe("minutesInShort", () => {
  it("takes the first four lines, bullets off", () => {
    expect(
      minutesInShort("- One\n\n* Two\n\u2022 Three\nFour\n- Five"),
    ).toEqual(["One", "Two", "Three", "Four"]);
    expect(minutesInShort(null)).toEqual([]);
  });
});

describe("minutesDecided", () => {
  it("says each decision by its headline, or by its words", () => {
    expect(
      minutesDecided([
        { text: "It meets on Wednesdays.", headline: "New member education" },
        { text: "Social budget of $2,400" },
        { text: " ", headline: null },
      ]),
    ).toEqual(["New member education", "Social budget of $2,400"]);
  });
});

describe("minutesGist", () => {
  it("cuts a long line at a word, with an ellipsis", () => {
    const gist = minutesGist(`- ${"word ".repeat(60)}`)!;
    expect(gist.length).toBeLessThanOrEqual(141);
    expect(gist.endsWith("word…")).toBe(true);
  });
});

describe("notesSaveStatusLine", () => {
  it("says where a note-taker's save stands, and nothing while idle", () => {
    expect(notesSaveStatusLine("idle")).toBeNull();
    expect(notesSaveStatusLine("saving")).toBe("Saving…");
    expect(notesSaveStatusLine("saved")).toBe("Saved");
    expect(notesSaveStatusLine("failed")).toContain("Couldn't save your notes");
  });
});
