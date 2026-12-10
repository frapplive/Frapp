import { describe, expect, it } from "vitest";
import {
  DEFAULT_MEETING_SECTIONS,
  EMPTY_MEETING_CONTENT,
  MEETING_SECTION_KEYS,
  type MeetingContent,
} from "./meetings";
import { minutesReadSections } from "./minutes-read";
import {
  MINUTES_TABS,
  minutesNotesLayout,
  minutesSummarySections,
  minutesTabOf,
  minutesTabSectionLabel,
  minutesTabs,
  minutesTasksCount,
  minutesYours,
} from "./minutes-tabs";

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

describe("the tabs a meeting's page shows", () => {
  it("shows all four once the minutes are posted", () => {
    expect(minutesTabs({ status: "posted" })).toEqual(MINUTES_TABS);
    expect(MINUTES_TABS).toEqual(["summary", "notes", "tasks", "people"]);
  });

  it("shows all four on a draft only to whoever may edit it (3B7)", () => {
    expect(minutesTabs({ status: "draft", can_edit: true })).toEqual(
      MINUTES_TABS,
    );
    expect(minutesTabs({ status: "draft", can_edit: false })).toEqual([]);
  });

  it("shows none for a draft nobody here may edit, or a meeting with no minutes", () => {
    expect(minutesTabs({ status: "draft" })).toEqual([]);
    expect(minutesTabs(null)).toEqual([]);
    expect(minutesTabs(undefined)).toEqual([]);
  });
});

describe("which tab a section sits in", () => {
  it("puts every section in exactly one tab", () => {
    for (const key of MEETING_SECTION_KEYS) {
      expect(MINUTES_TABS).toContain(minutesTabOf(key));
    }
  });

  it("keeps the gist on Summary, the record on Notes, and the rest apart", () => {
    expect(minutesTabOf("tldr")).toBe("summary");
    expect(minutesTabOf("dates")).toBe("summary");
    expect(minutesTabOf("decisions")).toBe("notes");
    expect(minutesTabOf("tabled")).toBe("notes");
    expect(minutesTabOf("discussion_log")).toBe("notes");
    expect(minutesTabOf("action_items")).toBe("tasks");
    expect(minutesTabOf("attendees")).toBe("people");
  });

  it("splits what the read view draws between Summary and Notes, losing only the action items", () => {
    const read = minutesReadSections(DEFAULT_MEETING_SECTIONS, recorded);
    const notes = minutesNotesLayout(DEFAULT_MEETING_SECTIONS, recorded, false);
    expect(
      [
        ...minutesSummarySections(DEFAULT_MEETING_SECTIONS, recorded),
        ...notes.open,
        ...notes.rows.map((row) => row.key),
      ].sort(),
    ).toEqual(read.filter((key) => key !== "action_items").sort());
  });

  it("names In short and Discussion as the boards do", () => {
    expect(minutesTabSectionLabel("tldr")).toBe("In short");
    expect(minutesTabSectionLabel("discussion_log")).toBe("Discussion");
    expect(minutesTabSectionLabel("dates")).toBe("Coming up");
    expect(minutesTabSectionLabel("decisions")).toBe("Decisions");
  });
});

describe("Summary", () => {
  it("reads In short, then Coming up, with the summary behind In short", () => {
    expect(minutesSummarySections(DEFAULT_MEETING_SECTIONS, recorded)).toEqual([
      "tldr",
      "dates",
    ]);
  });

  it("shows the summary itself for minutes with no TL;DR", () => {
    expect(
      minutesSummarySections(
        DEFAULT_MEETING_SECTIONS,
        content({ summary: "Short meeting." }),
      ),
    ).toEqual(["summary"]);
  });

  it("leads with the reader's own action items, each at its stored place", () => {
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

describe("Notes", () => {
  it("lays Decisions and Tabled open, then the long sections as rows", () => {
    const notes = minutesNotesLayout(DEFAULT_MEETING_SECTIONS, recorded, true);
    expect(notes.open).toEqual(["decisions", "tabled"]);
    expect(notes.rows).toEqual([
      { key: "announcements", label: "Announcements", count: 2 },
      { key: "discussion_log", label: "Discussion", count: 2 },
      { key: "transcript", label: "Transcript", count: null },
    ]);
  });

  it("has no transcript row for a meeting with none, and no row for an empty section", () => {
    const notes = minutesNotesLayout(
      DEFAULT_MEETING_SECTIONS,
      content({ discussion_log: "Budget\n- Approved" }),
      false,
    );
    expect(notes.open).toEqual([]);
    expect(notes.rows.map((row) => row.key)).toEqual(["discussion_log"]);
  });

  it("keeps officer reports and old and new business as rows when they hold words", () => {
    const notes = minutesNotesLayout(
      DEFAULT_MEETING_SECTIONS,
      content({ officer_reports: "Treasurer: on budget." }),
      false,
    );
    expect(notes.rows).toEqual([
      { key: "officer_reports", label: "Officer reports", count: null },
    ]);
  });
});

describe("Tasks", () => {
  it("counts every action item, named or not", () => {
    expect(minutesTasksCount(recorded)).toBe(3);
    expect(minutesTasksCount(EMPTY_MEETING_CONTENT)).toBe(0);
  });
});
