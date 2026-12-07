import { describe, expect, it } from "vitest";
import { EMPTY_MEETING_CONTENT, type MeetingContent } from "./meetings";
import {
  actionItemTaskSeed,
  meetingHasEnded,
  minutesActionItemMatchKey,
  minutesActionMeta,
  minutesActionOwner,
  minutesActionRows,
  minutesActionSuggestions,
  minutesActionStatePrefix,
  minutesAttendanceDetail,
  minutesAttendeeGroups,
  minutesPreviewCuts,
  minutesDateTile,
  minutesJumps,
  minutesReadSections,
  minutesTopics,
  notesLookLikeTranscript,
  notesWordCount,
} from "./minutes-read";

const content = (patch: Partial<MeetingContent>): MeetingContent => ({
  ...EMPTY_MEETING_CONTENT,
  ...patch,
});

const ME = "11111111-1111-4111-8111-111111111111";
const YOU = "22222222-2222-4222-8222-222222222222";

describe("minutesReadSections", () => {
  const template = [
    "tldr",
    "summary",
    "dates",
    "decisions",
    "action_items",
    "attendees",
    "discussion_log",
  ] as const;

  it("leaves the summary to its expander once there is a TL;DR", () => {
    const sections = minutesReadSections(
      template,
      content({ tldr: "- Installation set", summary: "Long story." }),
    );
    expect(sections).toEqual(["tldr"]);
  });

  it("keeps the summary as its own block when there is no TL;DR", () => {
    expect(
      minutesReadSections(template, content({ summary: "Long story." })),
    ).toEqual(["summary"]);
  });

  it("drops empty sections and attendees", () => {
    const sections = minutesReadSections(
      template,
      content({
        dates: [{ date: "2026-11-28", text: "Installation" }],
        discussion_log: "Budget\n- Approved",
      }),
    );
    expect(sections).toEqual(["dates", "discussion_log"]);
  });
});

describe("minutesJumps", () => {
  it("lists each section with its count", () => {
    const minutes = content({
      dates: [{ date: "2026-11-28", text: "Installation" }],
      decisions: [{ text: "Approve budget", vote: null }],
      announcements: "Dues are due\n\nFormal on Friday",
      discussion_log: "Budget\n- Approved\nFormal\n- Venue booked",
    });
    const jumps = minutesJumps(
      ["dates", "decisions", "announcements", "discussion_log"],
      minutes,
    );
    expect(jumps).toEqual([
      { key: "dates", label: "Coming up", count: 1 },
      { key: "decisions", label: "Decisions", count: 1 },
      { key: "announcements", label: "Announcements", count: 2 },
      { key: "discussion_log", label: "Notes", count: 2 },
    ]);
  });

  it("is empty when there is only one place to go", () => {
    expect(
      minutesJumps(
        ["decisions"],
        content({ decisions: [{ text: "Approve budget", vote: null }] }),
      ),
    ).toEqual([]);
  });
});

describe("minutesDateTile", () => {
  it("reads the day as a calendar day", () => {
    expect(minutesDateTile("2026-11-28", new Date(2026, 10, 19))).toEqual({
      month: "NOV",
      day: "28",
      weekday: "Saturday",
      line: "Saturday",
    });
  });

  it("never says the month and day again beside the tile, only another year", () => {
    const now = new Date(2026, 10, 19);
    expect(minutesDateTile("2026-12-15", now).line).toBe("Tuesday");
    expect(minutesDateTile("2027-01-15", now).line).toBe("Friday, 2027");
  });

  it("is blank for a value that isn't a day", () => {
    expect(minutesDateTile("soon")).toEqual({
      month: "",
      day: "",
      weekday: "",
      line: "",
    });
  });
});

describe("minutesTopics", () => {
  it("groups the outline's points under their topics", () => {
    const topics = minutesTopics(
      "Budget\n- Approved $400\n  - For the formal\nRecruitment\n- Two events",
    );
    expect(topics.map((topic) => topic.title)).toEqual([
      "Budget",
      "Recruitment",
    ]);
    expect(topics[0]?.lines).toHaveLength(2);
    expect(topics[1]?.lines).toHaveLength(1);
  });

  it("reads notes typed by hand as one untitled topic", () => {
    const topics = minutesTopics(
      "We talked about the formal.\nEveryone agreed.",
    );
    expect(topics).toHaveLength(1);
    expect(topics[0]?.title).toBeNull();
    expect(topics[0]?.lines).toHaveLength(2);
  });

  it("is empty for empty notes", () => {
    expect(minutesTopics("")).toEqual([]);
  });
});

describe("minutesActionRows", () => {
  const items = [
    { text: "Order shirts", owner_user_id: null, due_date: null },
    { text: "Book venue", owner_user_id: YOU, due_date: "2026-12-01" },
    { text: "Email alumni", owner_user_id: ME, due_date: null },
    { text: "Send invites", owner_user_id: null, due_date: "2026-11-25" },
  ];

  it("lists the reader's own first, then by due day, then as written", () => {
    const rows = minutesActionRows(items, ME);
    expect(rows.map((row) => row.item.text)).toEqual([
      "Email alumni",
      "Send invites",
      "Book venue",
      "Order shirts",
    ]);
    expect(rows.map((row) => row.index)).toEqual([2, 3, 1, 0]);
    expect(rows[0]?.mine).toBe(true);
  });

  it("follows the task's named people once an item is one, else the minutes' owner (#6245)", () => {
    const marks = new Map([
      // The minutes named YOU; the task went to ME.
      [1, { who: { assignee_ids: [ME] } }],
      // The minutes named ME; the task went to YOU.
      [2, { who: { assignee_ids: [YOU] } }],
      // A task for a role names nobody: the minutes' owner stands.
      [3, { who: { assignee_ids: [] } }],
    ]);
    const mine = minutesActionRows(items, ME, marks)
      .filter((row) => row.mine)
      .map((row) => row.item.text);
    expect(mine).toEqual(["Book venue"]);
  });

  it("counts an item that names the reader among several as theirs (#6449)", () => {
    const rows = minutesActionRows(
      [
        { text: "Order shirts", owner_user_id: null, due_date: null },
        {
          text: "Sweep the porch",
          owner_user_id: null,
          due_date: null,
          assignee_ids: [YOU, ME],
        },
      ],
      ME,
    );
    expect(rows.map((row) => [row.item.text, row.mine])).toEqual([
      ["Sweep the porch", true],
      ["Order shirts", false],
    ]);
  });

  it("marks nothing as the reader's without a reader", () => {
    expect(minutesActionRows(items, null).some((row) => row.mine)).toBe(false);
  });

  it("puts the reader's own with a due day before their undated ones", () => {
    const rows = minutesActionRows(
      [
        { text: "Undated", owner_user_id: ME, due_date: null },
        { text: "Dated", owner_user_id: ME, due_date: "2026-12-01" },
      ],
      ME,
    );
    expect(rows.map((row) => row.item.text)).toEqual(["Dated", "Undated"]);
  });
});

describe("the read helpers both apps share (#5562)", () => {
  it("cuts a list only when Show all would hide more than one line", () => {
    expect(minutesPreviewCuts(5, 4)).toBe(false);
    expect(minutesPreviewCuts(6, 4)).toBe(true);
  });

  it("counts who attended, late included, or says it wasn't taken", () => {
    expect(minutesAttendanceDetail(null)).toBe("Not taken");
    expect(
      minutesAttendanceDetail({ present: [], late: [], excused: [] }),
    ).toBe("Not taken");
    expect(
      minutesAttendanceDetail({
        present: ["a", "b"],
        late: ["c"],
        excused: ["d"],
      }),
    ).toBe("3 attended");
  });

  it("writes an action item's line and what a screen reader hears first", () => {
    expect(
      minutesActionMeta({
        owner: "Sam",
        dueLabel: "Fri, Nov 21",
        group: { done: 2, total: 5 },
        done: false,
      }),
    ).toBe("Sam · Due Fri, Nov 21 · 2 of 5 done");
    expect(
      minutesActionMeta({
        owner: "Sam",
        dueLabel: null,
        group: { done: 5, total: 5 },
        done: true,
      }),
    ).toBe("Sam");
    // Overdue says so, until it is done (#6245).
    expect(
      minutesActionMeta({
        owner: "Sam",
        dueLabel: "Fri, Nov 21",
        group: null,
        done: false,
        overdue: true,
      }),
    ).toBe("Sam · Overdue");
    expect(
      minutesActionMeta({
        owner: "Sam",
        dueLabel: null,
        group: null,
        done: true,
        overdue: true,
      }),
    ).toBe("Sam");
    expect(minutesActionStatePrefix(true, true)).toBe("Done: ");
    expect(minutesActionStatePrefix(false, true, true)).toBe("Overdue: ");
    expect(minutesActionStatePrefix(true, true, true)).toBe("Done: ");
    expect(minutesActionStatePrefix(false, true)).toBe("Not done yet: ");
    expect(minutesActionStatePrefix(false, false)).toBe("");
  });
});

describe("notesLookLikeTranscript", () => {
  it("folds long notes and timestamped ones, not short typed notes", () => {
    expect(notesLookLikeTranscript("Budget approved.\nFormal Dec 5")).toBe(
      false,
    );
    expect(notesLookLikeTranscript("word ".repeat(700))).toBe(true);
    expect(
      notesLookLikeTranscript(
        "00:01 Paul: Call to order\n00:15 Shawn: Treasurer\n01:02 Paul: Next",
      ),
    ).toBe(true);
  });

  it("counts words", () => {
    expect(notesWordCount("  one two\nthree ")).toBe(3);
  });
});

describe("an action item's own Create task (#6051)", () => {
  const item = (text: string) => ({
    text,
    owner_user_id: null,
    due_date: null,
  });
  const suggestion = (
    id: string,
    quote: string | null,
    title = quote ?? "",
  ) => ({
    id,
    quote,
    task: { title },
  });

  it("matches an item to its suggestion whatever its case, spacing or punctuation", () => {
    expect(minutesActionItemMatchKey("  Book the BUS!  ")).toBe(
      minutesActionItemMatchKey("book the bus"),
    );
    const map = minutesActionSuggestions(
      [item("Order shirts"), item("Book the bus."), item("Call the DJ")],
      [
        suggestion("s-bus", "book the bus"),
        suggestion("s-shirts", "Order shirts"),
      ],
    );
    expect(map.get(0)?.id).toBe("s-shirts");
    expect(map.get(1)?.id).toBe("s-bus");
    // Nothing waiting for this one: already a task, dismissed, or none made.
    expect(map.has(2)).toBe(false);
  });

  it("gives a suggestion only to the first of two items that read the same", () => {
    const map = minutesActionSuggestions(
      [item("Order shirts"), item("order shirts.")],
      [suggestion("s-shirts", "Order shirts")],
    );
    expect([...map.keys()]).toEqual([0]);
  });

  it("falls back to the title for a suggestion with no quote, and skips one that isn't a task", () => {
    const map = minutesActionSuggestions(
      [item("Book the bus")],
      [
        { id: "event", quote: "Book the bus", task: null },
        suggestion("s-bus", null, "Book the bus"),
      ],
    );
    expect(map.get(0)?.id).toBe("s-bus");
  });

  const nameOf = (id: string) =>
    ({ u1: "Jake", u2: "Sam", u3: "Alex" })[id] ?? id;

  it("says who the task went to once it is one, else who the minutes named", () => {
    expect(
      minutesActionOwner({ ownerId: null, task: null, group: null, nameOf }),
    ).toBe("Nobody named yet");
    expect(
      minutesActionOwner({ ownerId: "u1", task: null, group: null, nameOf }),
    ).toBe("Jake");
    const who = (patch: object) => ({
      who: { audience: null, audience_name: null, assignee_ids: [], ...patch },
    });
    expect(
      minutesActionOwner({
        ownerId: null,
        task: who({ assignee_ids: ["u2"] }),
        group: null,
        nameOf,
      }),
    ).toBe("Sam");
    expect(
      minutesActionOwner({
        ownerId: "u1",
        task: who({ audience: "people", assignee_ids: ["u2", "u3"] }),
        group: { total: 2 },
        nameOf,
      }),
    ).toBe("Sam and Alex");
    expect(
      minutesActionOwner({
        ownerId: null,
        task: who({ audience: "role", audience_name: "Cabinet" }),
        group: { total: 6 },
        nameOf,
      }),
    ).toBe("Everyone in Cabinet");
    expect(
      minutesActionOwner({
        ownerId: null,
        task: who({ audience: "everyone" }),
        group: { total: 40 },
        nameOf,
      }),
    ).toBe("Everyone");
  });
});

describe("minutesAttendeeGroups", () => {
  it("lists present, late and excused, each only when it holds someone", () => {
    expect(
      minutesAttendeeGroups({ present: [ME], late: [], excused: [YOU] }),
    ).toEqual([
      { label: "Present", ids: [ME] },
      { label: "Excused", ids: [YOU] },
    ]);
    expect(minutesAttendeeGroups(null)).toEqual([]);
  });
});

describe("meetingHasEnded", () => {
  const now = Date.parse("2026-11-16T20:00:00Z");

  it("reads the event's end, or its start when it has none", () => {
    const start = "2026-11-16T19:00:00Z";
    expect(
      meetingHasEnded(
        { event_start_time: start, event_end_time: "2026-11-16T20:30:00Z" },
        now,
      ),
    ).toBe(false);
    expect(
      meetingHasEnded(
        { event_start_time: start, event_end_time: "2026-11-16T20:00:00Z" },
        now,
      ),
    ).toBe(true);
    expect(
      meetingHasEnded({ event_start_time: start, event_end_time: null }, now),
    ).toBe(true);
  });

  it("is never over when its times can't be read", () => {
    expect(meetingHasEnded({ event_start_time: "" }, now)).toBe(false);
  });
});

describe("actionItemTaskSeed", () => {
  it("opens the task form on the item's words, its member and its day", () => {
    expect(
      actionItemTaskSeed({
        text: "Order twelve chairs",
        owner_user_id: YOU,
        due_date: "2026-12-11",
      }),
    ).toEqual({
      title: "Order twelve chairs",
      who: { kind: "person", userId: YOU },
      dueDay: "2026-12-11",
      dueAt: null,
      subtasks: [],
      peopleOnly: true,
      dayOnly: true,
    });
  });

  it("names nobody and no day when the minutes gave neither", () => {
    const seed = actionItemTaskSeed({
      text: "Ask about a second washer",
      owner_user_id: null,
      due_date: null,
    });
    expect(seed.who).toBeNull();
    expect(seed.dueDay).toBeNull();
  });
});
