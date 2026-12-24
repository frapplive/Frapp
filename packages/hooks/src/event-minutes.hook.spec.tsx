/**
 * `useEventMinutes` and `useMinutesPart` (3B2, 3B4 and 3B7, #7280, #7287
 * and #7289): an event's posted minutes as its page lays them out, the
 * reader's own draft under the same tabs, and nothing for an event with none
 * or with someone else's draft, so it keeps the no-tabs body (R15).
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_MEETING_CONTENT, MINUTES_NOT_YET_COPY } from "@repo/validation";
import {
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
  on: true,
  chapterRead: true,
  /** The reads still out are on their first try. */
  firstTry: false,
  enabled: [] as boolean[],
  drafting: null as unknown,
  draftingPending: false,
  update: vi.fn(),
  canManageTasks: false,
  chatOnly: false,
}));

/** Stored minutes are read through their schema, which takes ids as UUIDs. */
const TESS_ID = "11111111-1111-4111-8111-111111111111";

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
vi.mock("./use-user", () => ({ useViewerUserId: () => "me" }));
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
  useComingUpTracking: () => ({ tracking: state.tracking }),
}));
vi.mock("./use-meetings", () => ({
  useMeetings: (options: { enabled?: boolean }) => {
    state.enabled.push(options.enabled !== false);
    return options.enabled === false
      ? query(undefined)
      : query(state.list, state.listError);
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
  state.list = [{ id: "m1", status: "posted" }];
  state.listError = null;
  state.meeting = meeting();
  state.meetingError = null;
  state.marks = [];
  state.tracking = [
    { event: { id: "e2" }, tasks: [] },
    { event: null, tasks: [] },
  ];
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
    expect(renderHook(() => useEventMinutes("e1")).result.current).toEqual({
      status: "none",
    });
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
      postedLine: MINUTES_NOT_YET_COPY.draftRow,
    });
    state.meeting = {
      ...state.meeting,
      content: EMPTY_MEETING_CONTENT,
    };
    expect(renderHook(() => useEventMinutes("e1")).result.current.status).toBe(
      "none",
    );
  });

  it("lays out the reader's own draft under the tabs, its action items by who (3B7)", () => {
    state.list = [{ id: "m1", status: "draft", created_by: "me" }];
    state.meeting = meeting({
      status: "draft",
      can_edit: true,
      posted_at: null,
      posted_by: null,
      updated_at: "2026-11-29T22:00:00.000Z",
      content: {
        ...meeting().content,
        action_items: [
          {
            text: "Order chairs",
            owner_user_id: TESS_ID,
            due_date: "2026-12-11",
          },
          { text: "Ask about a washer", owner_user_id: null, due_date: null },
          {
            text: "Submit your housing form",
            owner_user_id: null,
            due_date: null,
            audience: "invited",
          },
        ],
      },
    });
    const { result } = renderHook(() => useEventMinutes("e1"));
    const minutes = result.current;
    if (minutes.status !== "draft") throw new Error(minutes.status);
    expect(minutes.tabs).toEqual(["summary", "notes", "tasks", "people"]);
    expect(minutes.summary.yours).toEqual([]);
    // Read only: a draft offers no event from Coming up.
    expect(minutes.summary.comingUp.map((row) => row.eventId)).toEqual([
      null,
      null,
    ]);
    expect(minutes.notes.decisions).toHaveLength(2);
    expect(minutes.tasks.named.map((row) => row.title)).toEqual([
      "Order chairs",
      "Submit your housing form",
    ]);
    expect(minutes.tasks.named[1]?.whoLabel).toBe("Everyone invited");
    expect(minutes.tasks.nobody.map((row) => row.title)).toEqual([
      "Ask about a washer",
    ]);

    // A name set on the tab shows at once, through the editor's draft.
    act(() => {
      const items = minutes.editor.draft.content.action_items.map(
        (item, index) =>
          index === 1 ? { ...item, owner_user_id: TESS_ID } : item,
      );
      minutes.editor.edit({ action_items: items });
    });
    const after = result.current;
    if (after.status !== "draft") throw new Error(after.status);
    expect(after.tasks.nobody).toEqual([]);
    expect(after.tasks.named.map((row) => row.index)).toEqual([0, 1, 2]);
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
    expect(answer.tabs).toEqual(["summary", "notes", "tasks", "people"]);
    // Tasks are built from the marks once they are read.
    if (answer.tasks.status !== "ready") throw new Error(answer.tasks.status);
    expect(
      answer.tasks.open.map((row) => [row.index, row.status, row.taskId]),
    ).toEqual([[1, "overdue", "t1"]]);
    expect(answer.postedLine).toMatch(/^Minutes posted by Elias Brandt at \d/);
    // Only the reader's own, with where its task stands.
    expect(answer.summary.yours).toEqual([
      {
        index: 1,
        title: "Submit your housing form",
        meta: "Overdue",
        status: "overdue",
        taskId: "t1",
      },
    ]);
    expect(answer.summary.inShort).toEqual({
      heading: "In short",
      lines: ["Housing forms are due Thursday", "Formal moves to February 20"],
    });
    expect(
      answer.summary.comingUp.map((row) => [row.day, row.eventId]),
    ).toEqual([
      ["Friday, December 4", "e2"],
      ["Wednesday, December 9", null],
    ]);
    expect(answer.notes.decisions).toEqual([
      {
        title: "Three people on each kitchen crew",
        vote: "Passed 31 to 5",
        text: "Each kitchen crew has three people from the spring.",
      },
      { title: "Formal moves to February 20", vote: "", text: null },
    ]);
    expect(answer.notes.tabled).toEqual([{ text: "Parking spots", from: "" }]);
    expect(answer.notes.parts).toEqual([
      { part: "announcements", label: "Announcements", count: "2" },
      { part: "discussion_log", label: "Discussion", count: "2 topics" },
    ]);
  });

  it("offers the Not tasks rows to a reader who may give tasks, and to nobody else (#6062)", () => {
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
    expect(answer.notes.parts.at(-1)).toEqual({
      part: "transcript",
      label: "Transcript",
      count: null,
    });
  });

  it("is none, reading nothing, while the chapter has meetings off", () => {
    state.on = false;
    expect(renderHook(() => useEventMinutes("e1")).result.current).toEqual({
      status: "none",
    });
    expect(state.enabled).not.toContain(true);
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
    expect(
      answer.notes.parts.find((row) => row.part === "discussion_log"),
    ).toEqual({
      part: "discussion_log",
      label: "Discussion",
      count: null,
    });
  });

  it("words the head for minutes posted on a later day", () => {
    state.meeting = meeting({ posted_at: "2026-11-30T12:00:00Z" });
    const answer = renderHook(() => useEventMinutes("e1")).result.current;
    if (answer.status !== "posted") throw new Error(answer.status);
    expect(answer.postedLine).toBe(
      "Minutes posted by Elias Brandt on Monday, November 30",
    );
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

  it("never takes the tabs back once drawn, so minutes posted meanwhile don't", () => {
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
  it("reads posted minutes with no event under their own title, as the event page's tabs", () => {
    state.meeting = meeting({ event_id: null, event_name: "Retreat planning" });
    const read = renderHook(() => useMeetingMinutes("m1")).result.current;
    expect(read.status).toBe("posted");
    if (read.status !== "posted") return;
    expect(read.title).toMatch(/^Retreat planning · /);
    expect(read.postedLine).toContain("Elias Brandt");
    expect(read.summary.inShort?.lines.length).toBeGreaterThan(0);
    expect(read.tabs).toContain("notes");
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
    state.meeting = undefined;
    state.meetingError = { status: 404 };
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
});
