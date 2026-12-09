/**
 * `useEventMinutes` and `useMinutesPart` (3B2 and 3B4, #7280 and #7287):
 * an event's posted minutes as its page lays them out, and nothing for an
 * event with none or with only a draft, so it keeps the no-tabs body (R15).
 */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_MEETING_CONTENT } from "@repo/validation";
import { useEventMinutes, useMinutesPart } from "./event-minutes";

const state = vi.hoisted(() => ({
  list: undefined as unknown[] | undefined,
  listError: null as unknown,
  meeting: undefined as Record<string, unknown> | undefined,
  meetingError: null as unknown,
  marks: [] as unknown[],
  tracking: [] as unknown[],
  on: true,
  enabled: [] as boolean[],
}));

const query = (data: unknown, error: unknown = null) => ({
  data,
  error,
  isError: error !== null,
  isFetching: false,
  refetch: vi.fn(),
});

vi.mock("./use-now", () => ({ useNow: () => Date.parse("2026-12-01T12:00:00Z") }));
vi.mock("./use-user", () => ({ useViewerUserId: () => "me" }));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "poster" ? "Elias Brandt" : null),
    byId: { poster: "Elias Brandt", tess: "Tess Vaughn" },
    avatarFor: () => null,
  }),
}));
vi.mock("./chapter-gates", () => ({ useMeetingsOn: () => state.on }));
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
    sections: ["tldr", "summary", "dates", "decisions", "action_items", "tabled", "announcements", "discussion_log", "attendees"],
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
        { text: "Submit your housing form", owner_user_id: "me", due_date: "2026-12-03" },
      ],
      tabled: [
        { text: "Parking spots", first_meeting_id: null, first_start_time: null, times: 1 },
      ],
      announcements: "Dues are open\nFormal is in February",
      discussion_log: "Kitchen crews\n- Three on a crew\nFormal\n- Moved",
    },
    ...fields,
  };
}

beforeEach(() => {
  state.list = [{ id: "m1", status: "posted" }];
  state.listError = null;
  state.meeting = meeting();
  state.meetingError = null;
  state.marks = [];
  state.tracking = [{ event: { id: "e2" }, tasks: [] }, { event: null, tasks: [] }];
  state.on = true;
  state.enabled = [];
});

describe("useEventMinutes", () => {
  it("is none for an event with no minutes, or only a draft", () => {
    state.list = [];
    expect(renderHook(() => useEventMinutes("e1")).result.current).toEqual({
      status: "none",
    });
    state.list = [{ id: "m1", status: "draft" }];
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
    expect(answer.tasks.open.map((row) => [row.index, row.status, row.taskId])).toEqual([
      [1, "overdue", "t1"],
    ]);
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
    expect(answer.summary.comingUp.map((row) => [row.day, row.eventId])).toEqual([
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

  it("adds the transcript row, with no length: posting deleted the recording", () => {
    state.meeting = meeting({ transcript: "Speaker 1: Hello.", can_edit: true });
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
    expect(answer.notes.parts.find((row) => row.part === "discussion_log")).toEqual({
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
      transcript: "Elias Brandt: Next is kitchen crews.\nSpeaker 4: More nights?",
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
