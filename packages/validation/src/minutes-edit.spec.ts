import { describe, expect, it } from "vitest";
import {
  EMPTY_MEETING_CONTENT,
  MEETING_TABLED_MAX_TIMES,
  MEETING_VOTE_MAX,
  type MeetingTabledItem,
} from "./meetings";
import {
  BLANK_MINUTES_ROW,
  tabledRowFromAgenda,
  clampMeetingVote,
  cleanMeetingContent,
  minutesEditDraftOf,
  minutesStoredForm,
  sameMinutesDraft,
  type MinutesEditDraft,
  withAgendaTabled,
} from "./minutes-edit";

const draft = (
  patch: Partial<MinutesEditDraft["content"]>,
  type: Partial<Omit<MinutesEditDraft, "content">> = {},
): MinutesEditDraft => ({
  meeting_type: "chapter",
  other_label: "",
  ...type,
  content: { ...EMPTY_MEETING_CONTENT, ...patch },
});

describe("cleanMeetingContent", () => {
  it("drops a message to send once its words are cleared, and trims one kept", () => {
    const tell = (message: string) => ({
      text: "Tell Tess",
      owner_user_id: null,
      due_date: null,
      tell: { message, to_user_id: "tess", to_channel_id: null },
    });
    const { action_items } = cleanMeetingContent(
      draft({ action_items: [tell("  "), tell(" Bus at 8 ")] }).content,
    );
    expect(action_items.map((item) => item.tell?.message)).toEqual([
      "Bus at 8",
    ]);
  });

  it("drops blank rows and trims what is kept", () => {
    const cleaned = cleanMeetingContent(
      draft({
        decisions: [
          { text: "  Raise dues  ", vote: null, headline: "  " },
          BLANK_MINUTES_ROW.decision(),
        ],
        action_items: [
          BLANK_MINUTES_ROW.actionItem(),
          { text: " Book the hall ", owner_user_id: null, due_date: null },
        ],
        dates: [
          { date: "2026-11-28", text: " Installation " },
          { date: "", text: "No day yet" },
          BLANK_MINUTES_ROW.date(),
        ],
        tabled: [BLANK_MINUTES_ROW.tabled()],
      }).content,
    );
    expect(cleaned.decisions).toEqual([
      { text: "Raise dues", vote: null, headline: null },
    ]);
    expect(cleaned.action_items.map((item) => item.text)).toEqual([
      "Book the hall",
    ]);
    expect(cleaned.dates).toEqual([
      { date: "2026-11-28", text: "Installation" },
    ]);
    expect(cleaned.tabled).toEqual([]);
  });

  it("keeps a decision's headline as its words once its text is cleared", () => {
    const { decisions } = cleanMeetingContent(
      draft({
        decisions: [{ text: " ", vote: null, headline: " Raise dues " }],
      }).content,
    );
    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.text).toBe("Raise dues");
  });

  it("leaves text sections as typed", () => {
    expect(
      cleanMeetingContent(draft({ summary: " Hi " }).content).summary,
    ).toBe(" Hi ");
  });
});

describe("sameMinutesDraft", () => {
  it("treats a trailing space or an empty row as no change", () => {
    const stored = draft({ summary: "We met." });
    expect(sameMinutesDraft(stored, draft({ summary: "We met. " }))).toBe(true);
    expect(
      sameMinutesDraft(
        stored,
        draft({
          summary: "We met.",
          decisions: [BLANK_MINUTES_ROW.decision()],
        }),
      ),
    ).toBe(true);
  });

  it("treats cleared or padded details as the server stores them", () => {
    const item = { text: "Book the hall", owner_user_id: null, due_date: null };
    expect(
      sameMinutesDraft(
        draft({ action_items: [item] }),
        draft({ action_items: [{ ...item, details: "" }] }),
      ),
    ).toBe(true);
    expect(
      sameMinutesDraft(
        draft({ action_items: [{ ...item, details: "For the formal" }] }),
        draft({ action_items: [{ ...item, details: "For the formal " }] }),
      ),
    ).toBe(true);
    expect(
      cleanMeetingContent(
        draft({ action_items: [{ ...item, details: "  " }] }).content,
      ).action_items[0]?.details,
    ).toBeNull();
  });

  it("sees a word or a type change", () => {
    const stored = draft({ summary: "We met." });
    expect(sameMinutesDraft(stored, draft({ summary: "We met twice." }))).toBe(
      false,
    );
    expect(
      sameMinutesDraft(
        stored,
        draft({ summary: "We met." }, { meeting_type: "exec" }),
      ),
    ).toBe(false);
  });

  it("ignores the Other label unless the type is Other", () => {
    expect(minutesStoredForm(draft({}, { other_label: "Retreat" }))).toBe(
      minutesStoredForm(draft({})),
    );
  });
});

describe("minutesEditDraftOf", () => {
  it("reads stored minutes, filling what is missing", () => {
    const read = minutesEditDraftOf({
      meeting_type: "other",
      other_label: null,
      content: { summary: "Hi", decisions: "not a list" },
    });
    expect(read.other_label).toBe("");
    expect(read.content.summary).toBe("Hi");
    expect(read.content.decisions).toEqual([]);
  });
});

describe("clampMeetingVote", () => {
  it("keeps a count whole and in range", () => {
    expect(clampMeetingVote("12")).toBe(12);
    expect(clampMeetingVote("")).toBe(0);
    expect(clampMeetingVote("-3")).toBe(0);
    expect(clampMeetingVote("4.7")).toBe(4);
    expect(clampMeetingVote("99999999")).toBe(MEETING_VOTE_MAX);
  });
});

describe("Tabling from the agenda", () => {
  const agenda = [
    { id: "a1", text: "Budget", done: false },
    { id: "a2", text: "  ", done: false },
    {
      id: "a3",
      text: "Formal",
      done: false,
      tabled_from: {
        meeting_id: "m0",
        start_time: "2026-11-02T23:00:00Z",
        times: 2,
      },
    },
  ];

  it("starts a new item at once, and carries one tabled before", () => {
    expect(tabledRowFromAgenda(agenda[0]!)).toEqual({
      text: "Budget",
      first_meeting_id: null,
      first_start_time: null,
      times: 1,
    });
    expect(tabledRowFromAgenda(agenda[2]!)).toEqual({
      text: "Formal",
      first_meeting_id: "m0",
      first_start_time: "2026-11-02T23:00:00Z",
      times: 3,
    });
    expect(
      tabledRowFromAgenda({
        ...agenda[2]!,
        tabled_from: {
          ...agenda[2]!.tabled_from,
          times: MEETING_TABLED_MAX_TIMES,
        },
      }).times,
    ).toBe(MEETING_TABLED_MAX_TIMES);
  });
});

describe("withAgendaTabled (#6478)", () => {
  const from = {
    meeting_id: "11111111-1111-4111-8111-111111111111",
    start_time: "2026-11-11T19:00:00.000Z",
    times: 1,
  };
  const row = (text: string, extra: Partial<MeetingTabledItem> = {}) => ({
    text,
    first_meeting_id: null,
    first_start_time: null,
    times: 1,
    ...extra,
  });

  it("adds each item the agenda tabled, with its lineage", () => {
    expect(
      withAgendaTabled(
        [row("Hand-tabled")],
        [
          {
            id: "a",
            text: "Budget",
            done: false,
            tabled: true,
            tabled_from: from,
          },
          { id: "b", text: "Rush", done: true },
        ],
      ),
    ).toEqual([
      row("Hand-tabled"),
      row("Budget", {
        first_meeting_id: from.meeting_id,
        first_start_time: from.start_time,
        times: 2,
        agenda_item_id: "a",
      }),
    ]);
  });

  it("counts a hand-written row with the same words, and leaves it theirs", () => {
    const marked = [{ id: "a", text: "Budget", done: false, tabled: true }];
    expect(withAgendaTabled([row("budget.")], marked)).toEqual([
      row("budget."),
    ]);
    // Un-marking never takes off a row someone wrote.
    expect(
      withAgendaTabled([row("budget.")], [{ ...marked[0]!, tabled: false }]),
    ).toEqual([row("budget.")]);
  });

  it("puts back a linked row a save dropped, and takes off an un-marked one", () => {
    const agenda = [{ id: "a", text: "Budget", done: false, tabled: true }];
    expect(withAgendaTabled([], agenda)).toEqual([
      row("Budget", { agenda_item_id: "a" }),
    ]);
    expect(
      withAgendaTabled(
        [row("Budget", { agenda_item_id: "a" }), row("Mine")],
        [{ id: "a", text: "Budget", done: false }],
      ),
    ).toEqual([row("Mine")]);
  });
});
