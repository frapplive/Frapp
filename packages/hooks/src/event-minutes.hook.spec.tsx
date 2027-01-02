/**
 * `useEventMinutes` and `useMinutesPart` (3B2, 3B4 and 3B7, #7280, #7287
 * and #7289): an event's posted minutes as its page lays them out, the
 * reader's own draft to be written there, and nothing for an event with none
 * or with someone else's draft.
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_MEETING_CONTENT } from "@repo/validation";
import {
  eventMinutesRead,
  useEventMinutes,
  useEventMinutesComing,
  useMeetingMinutes,
  useMeetingMinutesPart,
  useMinutesPart,
} from "./event-minutes";

const state = vi.hoisted(() => ({
  list: undefined as unknown[] | undefined,
  listError: null as unknown,
  meeting: undefined as Record<string, unknown> | undefined,
  meetingError: null as unknown,
  marks: [] as unknown[],
  tracking: [] as unknown[],
  /** The list is what the chapter's whole one held, its own still read. */
  fromList: false,
  viewer: "me" as string | null,
  on: true,
  chapterRead: true,
  /** The reads still out are on their first try. */
  firstTry: false,
  enabled: [] as boolean[],
  drafting: null as unknown,
  draftingPending: false,
  update: vi.fn(),
  canManageTasks: false,
  canCreateEvents: false,
  chatOnly: false,
}));

const query = (data: unknown, error: unknown = null) => ({
  data,
  error,
  isError: error !== null,
  isSuccess: error === null && data !== undefined,
  isFetching: false,
  failureCount: 0,
  errorUpdateCount: 0,
  fetchStatus: data === undefined && state.firstTry ? "fetching" : "idle",
  refetch: vi.fn(),
});

vi.mock("./use-now", () => ({
  useNow: () => Date.parse("2026-12-01T12:00:00Z"),
}));
vi.mock("./use-user", () => ({ useViewerUserId: () => state.viewer }));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "poster" ? "Elias Brandt" : null),
    byId: { poster: "Elias Brandt", tess: "Tess Vaughn" },
    avatarFor: () => null,
  }),
}));
vi.mock("./chapter-gates", () => ({
  useMeetingsOn: () => state.on,
  useChatOnly: () => state.chatOnly,
}));
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => query(state.chapterRead ? { id: "c1" } : undefined),
}));
vi.mock("./coming-up-tracking", () => ({
  useComingUpTracking: () => ({
    tracking: state.tracking,
    canCreateEvents: state.canCreateEvents,
    ready: true,
  }),
}));
vi.mock("./use-event-types", () => ({
  useEventTypeColours: () => ({
    colourOf: (id: string | null) => (id === "social" ? "coral" : "plain"),
  }),
}));
vi.mock("./use-meetings", () => ({
  useMeetings: (options: { enabled?: boolean }) => {
    state.enabled.push(options.enabled !== false);
    return options.enabled === false
      ? query(undefined)
      : {
          ...query(state.list, state.listError),
          isPlaceholderData: state.fromList,
          isFetching: state.fromList,
        };
  },
  useMeeting: (id: string | null) =>
    query(id ? state.meeting : undefined, id ? state.meetingError : null),
  useMeetingActionItemTasks: () => query(state.marks),
  useCanManageTasks: () => state.canManageTasks,
  useMeetingDraft: () =>
    state.draftingPending ? query(undefined) : query(state.drafting),
  useUpdateMeeting: () => ({ mutateAsync: state.update }),
  usePostMeeting: () => ({ mutateAsync: vi.fn() }),
  useLinkMeetingEvent: () => ({ mutateAsync: vi.fn() }),
  useUnlinkMeetingEvent: () => ({ mutateAsync: vi.fn() }),
}));

function meeting(fields: Record<string, unknown> = {}) {
  return {
    id: "m1",
    event_id: "e1",
    event_name: "Chapter",
    event_start_time: "2026-11-29T12:00:00Z",
    status: "posted",
    posted_by: "poster",
    posted_at: "2026-11-29T13:05:00Z",
    sections: [
      "tldr",
      "summary",
      "dates",
      "decisions",
      "action_items",
      "tabled",
      "announcements",
      "discussion_log",
      "attendees",
    ],
    transcript: null,
    can_edit: false,
    content: {
      ...EMPTY_MEETING_CONTENT,
      tldr: "- Housing forms are due Thursday\n- Formal moves to February 20",
      summary: "The chapter met.",
      dates: [
        { date: "2026-12-04", text: "Power Point Night" },
        { date: "2026-12-09", text: "Composite retake" },
      ],
      decisions: [
        {
          text: "Each kitchen crew has three people from the spring.",
          headline: "Three people on each kitchen crew",
          vote: { for: 31, against: 5, abstain: 0 },
        },
        { text: "Formal moves to February 20", vote: null },
      ],
      action_items: [
        { text: "Order chairs", owner_user_id: "tess", due_date: null },
        {
          text: "Submit your housing form",
          owner_user_id: "me",
          due_date: "2026-12-03",
        },
      ],
      tabled: [
        {
          text: "Parking spots",
          first_meeting_id: null,
          first_start_time: null,
          times: 1,
        },
      ],
      announcements: "Dues are open\nFormal is in February",
      discussion_log: "Kitchen crews\n- Three on a crew\nFormal\n- Moved",
    },
    ...fields,
  };
}

beforeEach(() => {
  state.chatOnly = false;
  state.canManageTasks = false;
  state.canCreateEvents = false;
  state.list = [{ id: "m1", status: "posted" }];
  state.listError = null;
  state.meeting = meeting();
  state.meetingError = null;
  state.marks = [];
  state.tracking = [
    {
      event: {
        id: "e2",
        event_type_id: "social",
        when: { start_time: new Date(2026, 11, 4, 19).toISOString() },
      },
      tasks: [],
    },
    { event: null, tasks: [] },
  ];
  state.fromList = false;
  state.viewer = "me";
  state.on = true;
  state.chapterRead = true;
  state.firstTry = false;
  state.enabled = [];
  state.drafting = null;
  state.draftingPending = false;
  state.update = vi.fn();
});

describe("useEventMinutes", () => {
  it("is none for an event with no minutes, or only a draft", () => {
    state.list = [];
    expect(
      renderHook(() => useEventMinutes("e1")).result.current,
    ).toMatchObject({ status: "none", reading: false });
    // Someone else's draft is theirs until it posts.
    state.list = [{ id: "m1", status: "draft", created_by: "poster" }];
    state.meeting = meeting({ status: "draft", can_edit: true });
    expect(renderHook(() => useEventMinutes("e1")).result.current.status).toBe(
      "none",
    );
  });

  it("is none for the reader's own draft while Frapp drafts it, or while it is empty", () => {
    state.list = [{ id: "m1", status: "draft", created_by: "me" }];
    state.meeting = meeting({ status: "draft", can_edit: true });
    state.drafting = { status: "drafting" };
    expect(renderHook(() => useEventMinutes("e1")).result.current.status).toBe(
      "none",
    );
    // Not read yet: it may be Frapp drafting again over words already there.
    state.drafting = null;
    state.draftingPending = true;
    expect(renderHook(() => useEventMinutes("e1")).result.current.status).toBe(
      "none",
    );
    state.draftingPending = false;
    state.meeting = meeting({
      status: "draft",
      can_edit: true,
      content: EMPTY_MEETING_CONTENT,
    });
    expect(renderHook(() => useEventMinutes("e1")).result.current.status).toBe(
      "none",
    );
  });

  it("reads the reader's own draft as the minutes while the chapter is chat only, and never an empty one (#8877)", () => {
    state.chatOnly = true;
    state.list = [{ id: "m1", status: "draft", created_by: "me" }];
    state.meeting = meeting({
      status: "draft",
      can_edit: false,
      posted_at: null,
      posted_by: null,
      updated_at: "2026-11-29T22:00:00.000Z",
    });
    expect(
      renderHook(() => useEventMinutes("e1")).result.current,
    ).toMatchObject({
      status: "posted",
      canAdd: false,
    });
    state.meeting = {
      ...state.meeting,
      content: EMPTY_MEETING_CONTENT,
    };
    expect(renderHook(() => useEventMinutes("e1")).result.current.status).toBe(
      "none",
    );
  });

  it("is the reader's own draft to write, with what of it is only read (3B7)", () => {
    state.list = [{ id: "m1", status: "draft", created_by: "me" }];
    state.meeting = meeting({
      status: "draft",
      can_edit: true,
      posted_at: null,
      posted_by: null,
      updated_at: "2026-11-29T22:00:00.000Z",
      transcript: "Speaker 1: Hello.",
      sections: [...meeting().sections, "officer_reports"],
      content: { ...meeting().content, officer_reports: "On budget." },
    });
    const { result, rerender } = renderHook(() => useEventMinutes("e1"));
    const minutes = result.current;
    if (minutes.status !== "draft") throw new Error(minutes.status);
    // Announcements and Discussion are written on the page, so neither is a
    // row that opens.
    expect(minutes.parts.map((row) => row.part)).toEqual([
      "officer_reports",
      "transcript",
    ]);
    act(() => minutes.editor.edit({ tldr: "- We met" }));
    const after = result.current;
    if (after.status !== "draft") throw new Error(after.status);
    expect(after.editor.draft.content.tldr).toBe("- We met");

    // Cleared and saved empty, it stays to be written: the start card never
    // takes the page from under whoever is typing.
    state.meeting = { ...state.meeting, content: EMPTY_MEETING_CONTENT };
    rerender();
    expect(result.current.status).toBe("draft");
  });

  it("reads a draft nobody here may edit as none", () => {
    state.list = [{ id: "m1", status: "draft", created_by: "me" }];
    state.meeting = meeting({ status: "draft", can_edit: false });
    expect(renderHook(() => useEventMinutes("e1")).result.current.status).toBe(
      "none",
    );
  });

  it("is loading until the list answers, and an error when it can't", () => {
    state.list = undefined;
    expect(renderHook(() => useEventMinutes("e1")).result.current.status).toBe(
      "loading",
    );
    state.listError = new Error("offline");
    expect(renderHook(() => useEventMinutes("e1")).result.current.status).toBe(
      "error",
    );
  });

  it("is none when the posted minutes are gone for this viewer", () => {
    state.meeting = undefined;
    state.meetingError = { statusCode: 404 };
    expect(renderHook(() => useEventMinutes("e1")).result.current.status).toBe(
      "none",
    );
    state.meetingError = { statusCode: 500 };
    expect(renderHook(() => useEventMinutes("e1")).result.current.status).toBe(
      "error",
    );
  });

  it("lays out posted minutes for the page", () => {
    state.marks = [
      {
        index: 1,
        done: false,
        group: null,
        status: "overdue",
        who: { audience: null, audience_name: null, assignee_ids: [] },
        task: { id: "t1" },
      },
    ];
    const answer = renderHook(() => useEventMinutes("e1")).result.current;
    if (answer.status !== "posted") throw new Error(answer.status);
    // Tasks are built from the marks once they are read.
    if (answer.tasks.status !== "ready") throw new Error(answer.tasks.status);
    expect(
      answer.tasks.open.map((row) => [row.index, row.status, row.taskId]),
    ).toEqual([[1, "overdue", "t1"]]);
    expect(answer.writtenBy).toBe("Written by Elias Brandt.");
    // Only the reader's own, with where its task stands.
    expect(answer.yours).toEqual([
      {
        index: 1,
        title: "Submit your housing form",
        line: "Overdue",
        status: "overdue",
        taskId: "t1",
      },
    ]);
    expect(answer.inShort).toEqual({
      heading: "In short",
      lines: ["Housing forms are due Thursday", "Formal moves to February 20"],
    });
    // One on the calendar says its own time in its type's color; the other
    // is plain, with its weekday.
    expect(answer.comingUp).toEqual([
      {
        date: "2026-12-04",
        title: "Power Point Night",
        day: { month: "Dec", date: "4" },
        line: "Friday at 7:00 PM",
        color: "coral",
        eventId: "e2",
      },
      {
        date: "2026-12-09",
        title: "Composite retake",
        day: { month: "Dec", date: "9" },
        line: "Wednesday",
        color: "plain",
        eventId: null,
      },
    ]);
    expect(answer.decisions).toEqual([
      {
        title: "Three people on each kitchen crew",
        text: "Each kitchen crew has three people from the spring.",
        outcome: "passed",
        vote: { words: "Passed 31 to 5", share: 31 / 36 },
      },
      {
        title: "Formal moves to February 20",
        text: null,
        // Nobody counted, so nothing says which way it went.
        outcome: "decided",
        vote: null,
      },
    ]);
    expect(answer.tabled).toEqual([{ text: "Parking spots", from: "" }]);
    expect(answer.parts).toEqual([
      { part: "tasks", label: "Tasks", count: "2" },
      { part: "announcements", label: "Announcements", count: "2" },
      { part: "discussion_log", label: "Discussion", count: "2 topics" },
    ]);
  });

  it("offers Add on its dates only to whoever may make events", () => {
    const canAdd = () => {
      const answer = renderHook(() => useEventMinutes("e1")).result.current;
      return answer.status === "posted" && answer.canAdd;
    };
    expect(canAdd()).toBe(false);
    state.canCreateEvents = true;
    expect(canAdd()).toBe(true);
  });

  it("offers the Not tasks yet rows to a reader who may give tasks, and to nobody else (#6062)", () => {
    state.marks = [];
    const makeable = () => {
      const answer = renderHook(() => useEventMinutes("e1")).result.current;
      if (answer.status !== "posted" || answer.tasks.status !== "ready") {
        throw new Error(answer.status);
      }
      return answer.tasks.notTasks.map((row) => row.makeable);
    };
    expect(makeable().length).toBeGreaterThan(0);
    expect(makeable().some(Boolean)).toBe(false);
    state.canManageTasks = true;
    expect(makeable().every(Boolean)).toBe(true);
  });

  it("adds the transcript row, with no length: posting deleted the recording", () => {
    state.meeting = meeting({
      transcript: "Speaker 1: Hello.",
      can_edit: true,
    });
    const answer = renderHook(() => useEventMinutes("e1")).result.current;
    if (answer.status !== "posted") throw new Error(answer.status);
    expect(answer.canEdit).toBe(true);
    expect(answer.parts.at(-1)).toEqual({
      part: "transcript",
      label: "Transcript",
      count: null,
    });
  });

  it("is none, reading nothing, while the chapter has meetings off", () => {
    state.on = false;
    const none = renderHook(() => useEventMinutes("e1")).result.current;
    expect(none).toMatchObject({ status: "none" });
    expect(eventMinutesRead(none)).toBe(true);
    expect(state.enabled).not.toContain(true);
  });

  it("isn't known to have none until the chapter, the viewer and its own list are read", () => {
    const known = () => {
      const minutes = renderHook(() => useEventMinutes("e1")).result.current;
      expect(minutes.status).toBe("none");
      return eventMinutesRead(minutes);
    };
    state.list = [];
    expect(known()).toBe(true);
    // Whether the chapter has meetings on isn't read yet.
    Object.assign(state, { on: false, chapterRead: false, firstTry: true });
    expect(known()).toBe(false);
    Object.assign(state, { on: true, chapterRead: true, firstTry: false });
    // A draft, and not yet whose page this is.
    state.list = [{ id: "m1", status: "draft", created_by: "me" }];
    state.viewer = null;
    expect(known()).toBe(false);
    state.viewer = "me";
    state.list = [];
    state.fromList = true;
    expect(known()).toBe(false);
  });

  it("counts no topics for notes with no topic headings", () => {
    state.meeting = meeting({
      content: {
        ...meeting().content,
        discussion_log: "- Three on a crew\n- Formal moved",
      },
    });
    const answer = renderHook(() => useEventMinutes("e1")).result.current;
    if (answer.status !== "posted") throw new Error(answer.status);
    expect(answer.parts.find((row) => row.part === "discussion_log")).toEqual({
      part: "discussion_log",
      label: "Discussion",
      count: null,
    });
  });

  it("says a chat only chapter's draft is one, at its end", () => {
    state.chatOnly = true;
    state.list = [{ id: "m1", status: "draft", created_by: "me" }];
    state.meeting = meeting({ status: "draft", created_by: "poster" });
    const answer = renderHook(() => useEventMinutes("e1")).result.current;
    if (answer.status !== "posted") throw new Error(answer.status);
    expect(answer.writtenBy).toBe("Draft, written by Elias Brandt.");
  });
});

describe("useEventMinutesComing (#7607)", () => {
  type Phase = "upcoming" | "live" | "past";
  const page = (phase: Phase = "past") =>
    renderHook(
      (props: { phase: Phase; eventId: string }) => {
        const minutes = useEventMinutes(props.eventId);
        return useEventMinutesComing(props.eventId, props.phase, minutes);
      },
      { initialProps: { phase, eventId: "e1" } },
    );

  it("holds the minutes' places for an event that is over, until they are in", () => {
    state.list = undefined;
    state.firstTry = true;
    expect(page("live").result.current).toBe(false);
    expect(page("upcoming").result.current).toBe(false);
    const { result, rerender } = page();
    expect(result.current).toBe(true);
    state.list = [{ id: "m1", status: "posted" }];
    state.meeting = undefined;
    rerender({ phase: "past", eventId: "e1" });
    expect(result.current).toBe(true);
    state.meeting = meeting();
    rerender({ phase: "past", eventId: "e1" });
    expect(result.current).toBe(false);
  });

  it("lets go of a read that failed or can't be sent", () => {
    state.list = undefined;
    expect(page().result.current).toBe(false);
  });

  it("never takes the page back once drawn, so minutes posted meanwhile don't", () => {
    state.list = [];
    state.firstTry = true;
    const { result, rerender } = page();
    expect(result.current).toBe(false);
    state.list = [{ id: "m1", status: "posted" }];
    state.meeting = undefined;
    rerender({ phase: "past", eventId: "e1" });
    expect(result.current).toBe(false);
    // Another event's page starts over.
    rerender({ phase: "past", eventId: "e2" });
    expect(result.current).toBe(true);
  });
});

describe("useMinutesPart", () => {
  it("opens a text part as its lines, and Discussion by topic", () => {
    const lines = renderHook(() => useMinutesPart("e1", "announcements")).result
      .current;
    if (lines.status !== "ready") throw new Error(lines.status);
    expect(lines.title).toBe("Announcements");
    expect(lines.subtitle).toBe("Chapter · Sunday, November 29");
    expect(lines.body.kind).toBe("lines");

    const topics = renderHook(() => useMinutesPart("e1", "discussion_log"))
      .result.current;
    if (topics.status !== "ready" || topics.body.kind !== "topics") {
      throw new Error("not topics");
    }
    expect(topics.body.topics.map((topic) => topic.title)).toEqual([
      "Kitchen crews",
      "Formal",
    ]);
  });

  it("opens the transcript with its voices and the members it names", () => {
    state.meeting = meeting({
      transcript:
        "Elias Brandt: Next is kitchen crews.\nSpeaker 4: More nights?",
    });
    const page = renderHook(() => useMinutesPart("e1", "transcript")).result
      .current;
    if (page.status !== "ready" || page.body.kind !== "transcript") {
      throw new Error("not the transcript");
    }
    expect(page.subtitle).toBe("Chapter · Sunday, November 29 · 2 voices");
    expect([...page.body.speakers.keys()]).toEqual(["Elias Brandt"]);
  });

  it("finds a member by name whatever space the transcript left after it", () => {
    state.meeting = meeting({ transcript: "Elias Brandt : We passed it." });
    const page = renderHook(() => useMinutesPart("e1", "transcript")).result
      .current;
    if (page.status !== "ready" || page.body.kind !== "transcript") {
      throw new Error("not the transcript");
    }
    const speaker = page.body.turns[0]?.speaker ?? "";
    expect(page.body.speakers.get(speaker)?.userId).toBe("poster");
  });

  it("opens Tasks with every action item", () => {
    const page = renderHook(() => useMinutesPart("e1", "tasks")).result.current;
    if (page.status !== "ready" || page.body.kind !== "tasks") {
      throw new Error("not the tasks");
    }
    expect(page.title).toBe("Tasks");
    expect(page.meetingId).toBe("m1");
    expect(page.body.tasks).toMatchObject({ status: "ready", total: 2 });
  });

  it("is gone for a part these minutes don't hold", () => {
    expect(
      renderHook(() => useMinutesPart("e1", "old_business")).result.current,
    ).toEqual({ status: "gone" });
    expect(
      renderHook(() => useMinutesPart("e1", "transcript")).result.current,
    ).toEqual({ status: "gone" });
  });
});

describe("useMeetingMinutes (#7809)", () => {
  it("reads posted minutes with no event as the event page does", () => {
    state.meeting = meeting({ event_id: null, event_name: "Retreat planning" });
    const read = renderHook(() => useMeetingMinutes("m1")).result.current;
    expect(read.status).toBe("posted");
    if (read.status !== "posted") return;
    expect(read.meeting.event_name).toBe("Retreat planning");
    expect(read.writtenBy).toContain("Elias Brandt");
    expect(read.inShort?.lines.length).toBeGreaterThan(0);
  });

  it("sends minutes with an event, or a draft, elsewhere", () => {
    const withEvent = renderHook(() => useMeetingMinutes("m1")).result.current;
    expect(withEvent.status).toBe("elsewhere");
    state.meeting = meeting({ event_id: null, status: "draft" });
    expect(
      renderHook(() => useMeetingMinutes("m1")).result.current.status,
    ).toBe("elsewhere");
  });

  it("says minutes that are gone are gone, and a failed read can be tried again", () => {
    // Deleted since they were read: the last answer is still in hand.
    state.meeting = meeting({ event_id: null });
    state.meetingError = { status: 404 };
    expect(
      renderHook(() => useMeetingMinutes("m1")).result.current.status,
    ).toBe("none");
    state.meeting = undefined;
    expect(
      renderHook(() => useMeetingMinutes("m1")).result.current.status,
    ).toBe("none");
    state.meetingError = { status: 500 };
    expect(
      renderHook(() => useMeetingMinutes("m1")).result.current.status,
    ).toBe("error");
    state.meetingError = null;
    expect(
      renderHook(() => useMeetingMinutes("m1")).result.current.status,
    ).toBe("loading");
    state.on = false;
    expect(
      renderHook(() => useMeetingMinutes("m1")).result.current.status,
    ).toBe("none");
    // The chapter not read yet is not meetings off: it waits, never "gone".
    state.chapterRead = false;
    expect(
      renderHook(() => useMeetingMinutes("m1")).result.current.status,
    ).toBe("loading");
  });

  it("opens a part of them on its own page, and hands one of minutes with an event on", () => {
    state.meeting = meeting({ event_id: null });
    const read = renderHook(() => useMeetingMinutesPart("m1", "announcements"))
      .result.current;
    expect(read.page.status).toBe("ready");
    expect(read.elsewhere).toBeNull();
    // Minutes with an event now: the page takes the part on to them.
    state.meeting = meeting();
    const moved = renderHook(() => useMeetingMinutesPart("m1", "announcements"))
      .result.current;
    expect(moved.page.status).toBe("loading");
    expect(moved.elsewhere?.event_id).toBe("e1");
  });

  it("says they have no agenda and no people only once they are read", () => {
    const status = () =>
      renderHook(() => useMeetingMinutesPart("m1", "people")).result.current
        .page.status;
    state.meeting = undefined;
    expect(status()).toBe("loading");
    state.meetingError = { status: 500 };
    expect(status()).toBe("error");
    state.meetingError = null;
    state.meeting = meeting({ event_id: null });
    expect(status()).toBe("gone");
  });
});
