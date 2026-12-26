import { describe, expect, it } from "vitest";
import { buildResourceIndex } from "./resources-browse";
import {
  documentRow,
  folderRow,
  meetingRow,
  minutesDocument,
} from "./resources-fixtures";
import {
  MINUTES_LIST_WORDS,
  isMinutesPlace,
  lastMeeting,
  minutesFilterRow,
  minutesFound,
  minutesList,
  minutesMonths,
  minutesOpening,
  minutesOpeningWebHref,
  minutesPlaceName,
  minutesRootPlace,
  minutesRowOpening,
  placeFromAddress,
  type MinutesListFilter,
} from "./resources-minutes";
import type { ResourcesPlace } from "./resources-view";

/** Noon, so a day's arithmetic never crosses midnight in any zone. */
const NOW = new Date(2026, 11, 8, 12, 0, 0);
/** A local day at 7 PM, as a meeting's start. */
const day = (month: number, date: number, year = 2026) =>
  new Date(year, month, date, 19, 0, 0).toISOString();

const VIEWER = "user-viewer";
const NAMES: Record<string, string> = {
  "user-tess": "Tess Vaughn",
  "user-jordan": "Jordan Ellis",
};
const nameFor = (id: string) => NAMES[id] ?? null;
const colourOf = (id: string | null | undefined) =>
  id === "type-exec" ? ("amber" as const) : ("plain" as const);

/** R7Find's chapter: a Minutes folder with two series inside it. */
function library() {
  const folders = [
    folderRow("Minutes", { minutes_series_key: "root" }),
    folderRow("Minutes / Chapter", { minutes_series_key: "series-chapter" }),
    folderRow("Minutes / Cabinet", { minutes_series_key: "series-exec" }),
    folderRow("Minutes / Scans"),
    folderRow("Rush"),
  ];
  const documents = [
    minutesDocument("m-29", "Minutes / Chapter", {
      event_name: "Chapter",
      event_start_time: day(10, 29),
      decision_count: 6,
      action_item_count: 18,
      gist: "Formal moved to the Saturday",
      in_short: ["Formal moved to the Saturday", "Dues are due December 8"],
      decided: ["Buy a new grill"],
    }),
    minutesDocument("m-23", "Minutes / Cabinet", {
      event_name: "Cabinet Meeting",
      event_start_time: day(10, 23),
      meeting_type: "exec",
      decision_count: 3,
      action_item_count: 9,
      recorded: true,
    }),
    minutesDocument("m-17", "Minutes", {
      event_name: "Recruitment Committee",
      event_start_time: day(10, 17),
      meeting_type: "committee",
      action_item_count: 1,
    }),
    minutesDocument("m-old", "Minutes / Chapter", {
      event_name: "Chapter",
      event_start_time: day(10, 30, 2025),
    }),
    documentRow("Spring minutes.pdf", {
      folder: "Minutes",
      created_at: "2026-03-01T00:00:00Z",
    }),
    documentRow("Fall minutes.pdf", {
      folder: "Minutes / Chapter",
      created_at: "2026-10-01T00:00:00Z",
    }),
    documentRow("Rush budget", { folder: "Rush" }),
  ];
  return buildResourceIndex(folders, documents);
}

const meetings = [
  meetingRow("m-29", {
    event_name: "Chapter",
    event_start_time: day(10, 29),
    created_by: VIEWER,
    series_key: "series-chapter",
  }),
  meetingRow("m-23", {
    event_name: "Cabinet Meeting",
    event_start_time: day(10, 23),
    meeting_type: "exec",
    created_by: "user-tess",
    series_key: "series-exec",
    event_type_id: "type-exec",
  }),
  meetingRow("m-17", {
    event_name: "Recruitment Committee",
    event_start_time: day(10, 17),
    meeting_type: "committee",
    created_by: "user-jordan",
    event_id: null,
  }),
  meetingRow("m-30", {
    event_name: "Cabinet Meeting",
    event_start_time: day(10, 30),
    meeting_type: "exec",
    status: "draft",
    posted_at: null,
    created_by: "user-tess",
    series_key: "series-exec",
  }),
];

const toWrite = [
  {
    event_id: "event-dec-1",
    name: "Recruitment Committee",
    start_time: day(11, 1),
    end_time: day(11, 1),
  },
  // Its minutes are already started (m-30's event): not offered again.
  {
    event_id: "event-m-30",
    name: "Cabinet Meeting",
    start_time: day(10, 30),
    end_time: day(10, 30),
  },
];

function placeNamed(name: string): ResourcesPlace {
  const place = library().byFolderName.get(name);
  if (!place) throw new Error(`no place ${name}`);
  return place as ResourcesPlace;
}

function list(
  name: string,
  options: {
    filter?: MinutesListFilter;
    query?: string;
    meetings?: typeof meetings | undefined;
  } = {},
) {
  return minutesList({
    place: placeNamed(name),
    meetings: "meetings" in options ? options.meetings : meetings,
    toWrite,
    viewerId: VIEWER,
    nameFor,
    colourOf,
    now: NOW,
    filter: options.filter ?? "all",
    query: options.query ?? "",
  });
}

describe("isMinutesPlace", () => {
  it("is the Minutes folder and its series folders, by key, never by name", () => {
    expect(isMinutesPlace(placeNamed("Minutes"))).toBe(true);
    expect(isMinutesPlace(placeNamed("Minutes / Chapter"))).toBe(true);
    expect(isMinutesPlace(placeNamed("Minutes / Scans"))).toBe(false);
    expect(isMinutesPlace(placeNamed("Rush"))).toBe(false);
    expect(isMinutesPlace(null)).toBe(false);
  });
});

describe("minutesPlaceName", () => {
  it("calls the chapter's folder Meetings, unless an officer named it", () => {
    const root = (name: string) =>
      minutesPlaceName(
        buildResourceIndex(
          [folderRow(name, { minutes_series_key: "root" })],
          [],
        ).folders[0] as ResourcesPlace,
      );
    expect(root("Minutes")).toBe("Meetings");
    expect(root("Meeting Minutes")).toBe("Meetings");
    expect(root("Meeting notes")).toBe("Meeting notes");
    expect(minutesPlaceName(placeNamed("Minutes / Chapter"))).toBe("Chapter");
  });
});

describe("today's Minutes view's address (3C13)", () => {
  it("lands `type=minutes` on the Minutes folder, whatever it is called, every series in it", () => {
    const index = library();
    const root = minutesRootPlace(index);
    expect(root?.folder?.name).toBe("Minutes");
    expect(placeFromAddress(index, null, "minutes")).toBe(root);
    // A renamed Minutes folder is still the one the link names.
    const renamed = buildResourceIndex(
      [
        folderRow("Meeting notes", { minutes_series_key: "root" }),
        folderRow("Meeting notes / Chapter", {
          minutes_series_key: "series-chapter",
        }),
      ],
      [],
    );
    expect(placeFromAddress(renamed, null, "minutes")?.folder?.name).toBe(
      "Meeting notes",
    );
  });

  it("lets a named folder win, and opens the top without a Minutes folder or another type", () => {
    const index = library();
    expect(placeFromAddress(index, "Rush", "minutes")?.folder?.name).toBe(
      "Rush",
    );
    expect(placeFromAddress(index, null, "pdf")).toBeUndefined();
    expect(placeFromAddress(index, null, null)).toBeUndefined();
    const none = buildResourceIndex([folderRow("Rush")], []);
    expect(minutesRootPlace(none)).toBeNull();
    expect(placeFromAddress(none, null, "minutes")).toBeUndefined();
  });
});

describe("minutesList", () => {
  it("flattens the series folders into one list, newest meeting first", () => {
    const result = list("Minutes");
    expect(
      result.posted.map(({ day: on, title }) => [on.month, on.date, title]),
    ).toEqual([
      ["Nov", "29", "Chapter"],
      ["Nov", "23", "Cabinet Meeting"],
      ["Nov", "17", "Recruitment Committee"],
      ["Nov", "30", "Chapter"],
    ]);
  });

  it("says what happened in a few lines, or else what the minutes hold", () => {
    const [nov29, nov23, nov17, old] = list("Minutes").posted;
    expect(nov29).toMatchObject({
      line: null,
      points: ["Formal moved to the Saturday", "Dues are due December 8"],
    });
    expect(nov23!.line).toBe("Recorded · 3 decisions · 9 action items");
    expect(nov17!.line).toBe("1 action item");
    expect(old!.line).toBeNull();
  });

  it("shows the gist alone from a server that sends no lines", () => {
    const index = library();
    const [doc] = index.documents;
    const minutes: Record<string, unknown> = { ...doc!.minutes! };
    delete minutes.in_short;
    delete minutes.decided;
    const [row] = minutesFound(
      [{ ...doc!, minutes: minutes as never }],
      new Map(),
      { colourOf, now: NOW, query: "" },
    );
    expect(row!.points).toEqual(["Formal moved to the Saturday"]);
  });

  it("says a ticket aloud with its day written out, its year only outside this one", () => {
    const [nov29, , , old] = list("Minutes").posted;
    expect(nov29!.label).toBe(
      "Chapter, Sunday, November 29, Formal moved to the Saturday, Dues are due December 8",
    );
    expect(old!.label).toBe("Chapter, Sunday, November 30, 2025");
  });

  it("gives posted minutes their event's type's colour, and a draft none", () => {
    const result = list("Minutes");
    expect(result.posted.map((row) => row.color)).toEqual([
      "plain",
      "amber",
      "plain",
      "plain",
    ]);
    const typed = meetings.map((meeting) => ({
      ...meeting,
      event_type_id: "type-exec",
    }));
    expect(
      list("Minutes", { meetings: typed }).notPosted.map((row) => row.color),
    ).toEqual(["plain", "plain"]);
  });

  it("puts drafts and meetings with none under what is being written, newest first", () => {
    const result = list("Minutes");
    expect(
      result.notPosted.map((row) => [row.kind, row.title, row.line]),
    ).toEqual([
      ["to-write", "Recruitment Committee", MINUTES_LIST_WORDS.noMinutesYet],
      ["draft", "Cabinet Meeting", "Tess Vaughn is drafting"],
    ]);
  });

  it("keeps a member's own draft in their words", () => {
    const own = meetings.map((meeting) =>
      meeting.id === "m-30"
        ? { ...meeting, created_by: VIEWER, decision_count: 2 }
        : meeting,
    );
    const draft = list("Minutes", { meetings: own }).notPosted.find(
      (row) => row.kind === "draft",
    );
    expect(draft).toMatchObject({ line: "Drafting", mine: true });
    const theirs = list("Minutes").notPosted.find(
      (row) => row.kind === "draft",
    );
    expect(theirs).toMatchObject({ mine: false });
  });

  it("lists only what the member's library holds: a hidden row stays hidden", () => {
    // m-23's row is not in the library this member reads (its folder's
    // list leaves them out), though `/v1/meetings` names it.
    const folders = [folderRow("Minutes", { minutes_series_key: "root" })];
    const index = buildResourceIndex(folders, [
      minutesDocument("m-29", "Minutes", {
        event_name: "Chapter",
        event_start_time: day(10, 29),
      }),
    ]);
    const result = minutesList({
      place: index.byFolderName.get("Minutes") as ResourcesPlace,
      meetings,
      toWrite: [],
      viewerId: VIEWER,
      nameFor,
      colourOf,
      now: NOW,
      filter: "all",
      query: "",
    });
    expect(result.posted.map((row) => row.key)).toEqual(["posted:m-29"]);
  });

  it("keeps the folder's series, other files and folders under the list", () => {
    const result = list("Minutes");
    expect(result.series.map((place) => place.label)).toEqual([
      "Chapter",
      "Cabinet",
    ]);
    expect(result.files.map((doc) => doc.title)).toEqual([
      "Fall minutes.pdf",
      "Spring minutes.pdf",
    ]);
    expect(result.folders.map((place) => place.label)).toEqual(["Scans"]);
    // A type filter leaves out what has no meeting type.
    const exec = list("Minutes", { filter: "exec" });
    expect([exec.files, exec.folders, exec.series]).toEqual([[], [], []]);
  });

  it("finds the folder's own files by name in a search", () => {
    const result = list("Minutes", { query: "spring" });
    expect(result.files.map((doc) => doc.title)).toEqual(["Spring minutes.pdf"]);
    expect(result.posted).toEqual([]);
    expect(result.series).toEqual([]);
  });

  it("draws a series folder as the list for that series alone", () => {
    const chapter = list("Minutes / Chapter");
    expect(chapter.posted.map((row) => row.key)).toEqual([
      "posted:m-29",
      "posted:m-old",
    ]);
    expect(chapter.notPosted).toEqual([]);
    const cabinet = list("Minutes / Cabinet");
    expect(cabinet.posted.map((row) => row.key)).toEqual(["posted:m-23"]);
    expect(cabinet.notPosted.map((row) => row.key)).toEqual(["draft:m-30"]);
  });

  it("counts each filter, and Other only under All", () => {
    const result = list("Minutes");
    expect(result.counts).toEqual({
      all: 6,
      chapter: 2,
      exec: 2,
      committee: 2,
    });
    const exec = list("Minutes", { filter: "exec" });
    expect([...exec.notPosted, ...exec.posted].map((row) => row.key)).toEqual([
      "draft:m-30",
      "posted:m-23",
    ]);
    // The filter never changes the counts it is picked from.
    expect(exec.counts).toEqual(result.counts);
  });

  it("searches the name, the day, the lines and the decisions only", () => {
    expect(
      list("Minutes", { query: "november 29" }).posted.map((row) => row.key),
    ).toEqual(["posted:m-29"]);
    expect(
      list("Minutes", { query: "formal" }).posted.map((row) => row.key),
    ).toEqual(["posted:m-29"]);
    // Found by a line or a decision, the ticket shows that one alone.
    expect(list("Minutes", { query: "dues" }).posted[0]!.points).toEqual([
      "Dues are due December 8",
    ]);
    expect(list("Minutes", { query: "grill" }).posted[0]!.points).toEqual([
      "Decided: Buy a new grill",
    ]);
    // Words from its name and one of its lines together still find it.
    expect(list("Minutes", { query: "chapter grill" }).posted).toHaveLength(1);
    expect(list("Minutes", { query: "budget" }).posted).toEqual([]);
    // The meta line's words are not searched.
    expect(list("Minutes", { query: "recorded" }).posted).toEqual([]);
    expect(list("Minutes", { query: "decisions" }).posted).toEqual([]);
  });

  it("lists posted minutes before the meetings read answers", () => {
    const result = list("Minutes", { meetings: undefined });
    expect(result.posted).toHaveLength(4);
    expect(
      result.posted.every(
        (row) => row.kind === "posted" && row.eventId === null,
      ),
    ).toBe(true);
  });
});

describe("minutesMonths", () => {
  it("puts tickets under their month, its year only outside this one", () => {
    const { posted } = list("Minutes");
    expect(
      minutesMonths(posted, NOW).map(({ month, count, rows }) => [
        month,
        count,
        rows.length,
      ]),
    ).toEqual([
      ["November", 3, 3],
      ["November 2025", 1, 1],
    ]);
  });

  it("cuts a long list and still counts the whole of the month it cuts in", () => {
    const { posted } = list("Minutes");
    expect(
      minutesMonths(posted, NOW, 2).map(({ month, count, rows }) => [
        month,
        count,
        rows.length,
      ]),
    ).toEqual([["November", 3, 2]]);
  });
});

describe("lastMeeting", () => {
  const last = (index: ReturnType<typeof library>) =>
    lastMeeting({
      index,
      meetings,
      viewerId: VIEWER,
      nameFor,
      colourOf,
      now: NOW,
    });

  it("is the newest posted meeting, wherever its minutes are filed", () => {
    expect(last(library())?.key).toBe("posted:m-29");
  });

  it("is the newest draft while none are posted, and else nothing", () => {
    const none = buildResourceIndex([folderRow("Rush")], []);
    expect(last(none)?.key).toBe("draft:m-30");
    expect(
      lastMeeting({
        index: none,
        meetings: undefined,
        viewerId: VIEWER,
        nameFor,
        colourOf,
        now: NOW,
      }),
    ).toBeNull();
  });
});

describe("where minutes open", () => {
  it("opens posted minutes on their meeting's page, a draft in the editor", () => {
    const [nov29, , nov17] = list("Minutes").posted;
    expect(minutesRowOpening(nov29 as never)).toEqual({
      kind: "event",
      eventId: "event-m-29",
    });
    // It has no event: its own page in the new look (#7809).
    expect(minutesRowOpening(nov17 as never)).toEqual({
      kind: "meeting",
      meetingId: "m-17",
    });
    // Not read yet: today's minutes page.
    expect(
      minutesRowOpening({ ...nov17, noEvent: false } as never),
    ).toEqual({ kind: "today", meetingId: "m-17" });
    const draft = list("Minutes").notPosted.find((row) => row.kind === "draft");
    expect(minutesRowOpening(draft as never)).toEqual({
      kind: "editor",
      meetingId: "m-30",
    });
  });

  it("opens a Resources row by its meeting, or today's page until it is read", () => {
    expect(minutesOpening("m-29", meetings[0])).toEqual({
      kind: "event",
      eventId: "event-m-29",
    });
    expect(minutesOpening("m-30", meetings[3])).toEqual({
      kind: "editor",
      meetingId: "m-30",
    });
    expect(minutesOpening("m-29", undefined)).toEqual({
      kind: "today",
      meetingId: "m-29",
    });
    // Posted with no event: their own page (#7809).
    expect(
      minutesOpening("m-17", { event_id: null, status: "posted" }),
    ).toEqual({ kind: "meeting", meetingId: "m-17" });
  });

  it("gives minutes with no event their own address on the web (#7809)", () => {
    expect(minutesOpeningWebHref({ kind: "meeting", meetingId: "m-17" })).toBe(
      "/events?meeting=m-17",
    );
  });
});

describe("minutesFilterRow", () => {
  it("offers each type with its count, and its chip says the type alone", () => {
    const picked: string[] = [];
    const row = minutesFilterRow({
      counts: { all: 34, chapter: 13, exec: 13, committee: 8 },
      value: "all",
      onChange: (value) => picked.push(value),
    });
    expect(row.options.map((option) => option.label)).toEqual([
      "All 34",
      "Chapter 13",
      "Exec 13",
      "Committees 8",
    ]);
    expect(row.options[3]!.short).toBe("Committees");
    row.onChange("exec");
    row.onChange("nonsense");
    expect(picked).toEqual(["exec", "all"]);
  });
});

describe("minutesOpeningWebHref", () => {
  it("gives the meeting's page, the editor, or today's page", () => {
    expect(minutesOpeningWebHref({ kind: "event", eventId: "e 1" })).toBe(
      "/events?event=e%201",
    );
    expect(minutesOpeningWebHref({ kind: "editor", meetingId: "m-1" })).toBe(
      "/events?minutes=m-1",
    );
    expect(minutesOpeningWebHref({ kind: "today", meetingId: "m-1" })).toBe(
      "/meetings/m-1",
    );
  });
});
