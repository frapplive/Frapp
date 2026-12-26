import { describe, expect, it } from "vitest";
import {
  DEFAULT_MEETING_SECTIONS,
  EMPTY_MEETING_CONTENT,
  type MeetingContent,
} from "./meetings";
import { minutesReadSections } from "./minutes-read";
import {
  minutesLayout,
  minutesTasksCount,
  minutesYours,
} from "./minutes-layout";

const ME = "11111111-1111-4111-8111-111111111111";
const YOU = "22222222-2222-4222-8222-222222222222";

const content = (patch: Partial<MeetingContent>): MeetingContent => ({
  ...EMPTY_MEETING_CONTENT,
  ...patch,
});

const item = (text: string, owner: string | null, due: string | null) => ({
  text,
  owner_user_id: owner,
  due_date: due,
});

/** A recorded chapter meeting, in the shape staging's posted ones have. */
const recorded = content({
  tldr: "- Housing forms are due Thursday\n- Formal moves to February 20",
  summary: "The chapter met for an hour.",
  dates: [{ date: "2026-12-12", text: "Gift Exchange" }],
  decisions: [{ text: "Three people on each kitchen crew", vote: null }],
  action_items: [
    item("Order twelve chairs", YOU, "2026-12-11"),
    item("Submit your housing form", ME, "2026-12-03"),
    item("Ask about a second washer", null, null),
  ],
  tabled: [
    {
      text: "Senior parking",
      first_meeting_id: null,
      first_start_time: null,
      times: 1,
    },
  ],
  announcements: "Composite retake Wednesday\n\nHouse closes December 18",
  discussion_log: "Housing\n- Forms due Thursday\nFormal\n- Moved a week",
});

const layout = (words: Partial<MeetingContent>, transcript = false) =>
  minutesLayout(DEFAULT_MEETING_SECTIONS, content(words), transcript);

describe("where each part of the minutes stands", () => {
  it("draws or opens every section that holds something, and no other", () => {
    const shown = minutesLayout(DEFAULT_MEETING_SECTIONS, recorded, false);
    expect(
      [
        shown.gist?.key,
        ...(shown.decided ? ["decisions"] : []),
        ...(shown.tabled ? ["tabled"] : []),
        ...shown.rows.map((row) => row.key),
        // These two are read by the page itself, from the minutes' own lists.
        "dates",
        "action_items",
      ].sort(),
    ).toEqual(
      minutesReadSections(DEFAULT_MEETING_SECTIONS, recorded)
        // The summary stays behind In short.
        .filter((key) => key !== "summary")
        .sort(),
    );
  });

  it("reads In short from the TL;DR, else the summary itself", () => {
    expect(layout(recorded).gist).toEqual({ key: "tldr", heading: "In short" });
    expect(layout({ summary: "Short meeting." }).gist).toEqual({
      key: "summary",
      heading: "Summary",
    });
    expect(layout({}).gist).toBeNull();
  });

  it("opens the long sections as rows, the transcript last", () => {
    expect(layout(recorded, true).rows).toEqual([
      { key: "announcements", label: "Announcements", count: 2 },
      { key: "discussion_log", label: "Discussion", count: 2 },
      { key: "transcript", label: "Transcript", count: null },
    ]);
  });

  it("has no row for an empty section, nor a transcript nobody made", () => {
    const shown = layout({ discussion_log: "Budget\n- Approved" });
    expect(shown.decided).toBe(false);
    expect(shown.tabled).toBe(false);
    expect(shown.rows.map((row) => row.key)).toEqual(["discussion_log"]);
  });

  it("keeps officer reports and old and new business as rows when they hold words", () => {
    expect(layout({ officer_reports: "Treasurer: on budget." }).rows).toEqual([
      { key: "officer_reports", label: "Officer reports", count: null },
    ]);
  });
});

describe("Yours", () => {
  it("is the reader's own action items, each at its stored place", () => {
    const yours = minutesYours(recorded.action_items, ME);
    expect(yours.map((row) => [row.item.text, row.index])).toEqual([
      ["Submit your housing form", 1],
    ]);
    expect(minutesYours(recorded.action_items, null)).toEqual([]);
  });

  it("counts an item made a task for the reader as theirs", () => {
    const marks = new Map([[0, { who: { assignee_ids: [ME, YOU] } }]]);
    expect(
      minutesYours(recorded.action_items, ME, marks).map((row) => row.index),
    ).toEqual([1, 0]);
  });
});

describe("Tasks", () => {
  it("counts every action item, named or not", () => {
    expect(minutesTasksCount(recorded)).toBe(3);
    expect(minutesTasksCount(EMPTY_MEETING_CONTENT)).toBe(0);
  });
});
