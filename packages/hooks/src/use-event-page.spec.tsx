/**
 * `useEventPage` (3A6, #7005): who sees what on the event page is the event
 * read's `can_take_attendance` and `can_decide_excuses` and the event's
 * phase, never a client copy of the rule. An organizer gets the roster once
 * check-in opens and Who's coming before; everyone else gets Who's coming
 * and no excuse list; a list that can't be read says so.
 */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useEventPage } from "./event-page";

const state = vi.hoisted(() => ({
  event: undefined as Record<string, unknown> | undefined,
  eventError: null as unknown,
  fromList: false,
  /** Calendar's row for it, kept when the read fails. */
  row: undefined as unknown,
  roster: { data: undefined, isError: false } as Record<string, unknown>,
  excuses: undefined as unknown,
  members: { data: [] as unknown[], isError: false } as Record<string, unknown>,
  classes: [] as unknown[],
  invitees: [] as unknown[] | null,
  permissions: [] as string[],
  attendance: undefined as unknown,
  own: {} as Record<string, unknown>,
  now: 0,
  enabled: {} as Record<string, boolean>,
  chatOnly: false,
}));

vi.mock("./chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./chapter-gates")>()),
  useChatOnly: () => state.chatOnly,
}));

const query = (data: unknown, extra: Record<string, unknown> = {}) => ({
  data,
  isError: false,
  isFetching: false,
  error: null,
  refetch: vi.fn(),
  ...extra,
});

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("./use-now", () => ({ useNow: () => state.now }));
vi.mock("./use-events", () => ({
  eventsQueryKey: () => ["events"],
  useEvent: () =>
    query(state.event, {
      error: state.eventError,
      isError: state.eventError !== null,
      isFetching: state.fromList,
      isPlaceholderData: state.fromList,
    }),
  useEvents: () => query([]),
}));
vi.mock("./held-row", async (importOriginal) => {
  const real = await importOriginal<typeof import("./held-row")>();
  return {
    ...real,
    useOverHeldRow: (read: Parameters<typeof real.useOverHeldRow>[0]) =>
      real.overHeldRow(read, () => state.row),
  };
});
vi.mock("./use-event-types", () => ({ useEventTypes: () => query([]) }));
vi.mock("./use-user", () => ({
  useMyPermissions: () => query({ permissions: state.permissions }),
  useViewerUserId: () => "me",
}));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({ nameFor: (id: string) => id }),
  useMembers: () => ({ ...query(undefined), ...state.members }),
}));
vi.mock("./use-pledge-classes", () => ({
  usePledgeClasses: () => query(state.classes),
}));
vi.mock("./use-event-invitees", () => ({
  useEventInvitees: () => state.invitees,
}));
vi.mock("./use-take-attendance", () => ({
  useAttendanceRoster: (_id: string, options: { enabled?: boolean }) => {
    state.enabled.roster = !!options.enabled;
    return { ...query(undefined), ...state.roster };
  },
}));
vi.mock("./use-attendance", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-attendance")>()),
  useMyAttendance: () => ({ ...query({ attendance: null }), ...state.own }),
  useAttendance: (_id: string, options: { enabled?: boolean }) => {
    state.enabled.attendance = !!options.enabled;
    return query(options.enabled ? state.attendance : undefined);
  },
}));
vi.mock("./use-event-excuses", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-event-excuses")>()),
  useRequiredOfViewer: () => () => true,
  useMyEventExcuse: () => query({ excuse: null, receiver: null }),
  useEventExcuses: (_id: string, options: { enabled?: boolean }) => {
    state.enabled.excuses = !!options.enabled;
    return query(options.enabled ? state.excuses : undefined);
  },
}));

const START = new Date("2026-12-06T23:48:00Z");
const END = new Date("2026-12-07T00:48:00Z");
const BEFORE = START.getTime() - 3 * 86_400_000;
const DURING = START.getTime() + 10 * 60_000;

function event(fields: Record<string, unknown> = {}) {
  return {
    id: "e1",
    name: "Chapter",
    timing: "timed",
    start_time: START.toISOString(),
    end_time: END.toISOString(),
    check_in_opens_minutes: 15,
    is_mandatory: true,
    can_take_attendance: false,
    can_decide_excuses: false,
    ...fields,
  };
}

const rosterRow = (id: string, status: string | null, required = true) => ({
  user_id: id,
  display_name: id,
  avatar_url: null,
  invited: true,
  required,
  status,
});

beforeEach(() => {
  state.chatOnly = false;
  state.event = event();
  state.eventError = null;
  state.fromList = false;
  state.row = undefined;
  state.attendance = undefined;
  state.own = {};
  state.roster = { data: undefined, isError: false };
  state.excuses = [];
  state.members = { data: [], isError: false };
  state.classes = [];
  state.invitees = [
    { user_id: "a", display_name: "Ann" },
    { user_id: "b", display_name: "Ben" },
  ];
  state.permissions = [];
  state.now = BEFORE;
  state.enabled = {};
});

function ready() {
  const { result } = renderHook(() => useEventPage("e1"));
  if (result.current.status !== "ready") {
    throw new Error(`expected ready, got ${result.current.status}`);
  }
  return result.current;
}

describe("useEventPage", () => {
  it("gives a member Who's coming and no roster or excuses, live or not", () => {
    state.now = DURING;
    const page = ready();
    expect(state.enabled).toEqual({
      roster: false,
      excuses: false,
      attendance: false,
    });
    expect(page.people).toMatchObject({ kind: "invitees", count: "2 people" });
    expect(page.excuses).toBeNull();
    expect(page.canEdit).toBe(false);
    expect(page.count?.words).toBe("Not marked");
    // No attendance button for anyone who doesn't take it (#7006).
    expect(page.attendanceAction).toBeNull();
  });

  it("gives the organizer Who's coming before check-in opens", () => {
    state.event = event({ can_take_attendance: true });
    const page = ready();
    expect(state.enabled.roster).toBe(false);
    expect(page.people?.kind).toBe("invitees");
    expect(page.count).toBeNull();
    // Nor before check-in opens.
    expect(page.attendanceAction).toBeNull();
  });

  it("gives the organizer the roster and its counts once check-in opens", () => {
    state.now = DURING;
    state.event = event({ can_take_attendance: true });
    state.roster = {
      data: {
        rows: [
          rosterRow("a", "PRESENT"),
          rosterRow("b", "LATE"),
          rosterRow("c", "EXCUSED"),
          rosterRow("d", null),
        ],
      },
      isError: false,
    };
    const page = ready();
    expect(state.enabled.roster).toBe(true);
    expect(page.people).toMatchObject({ kind: "roster", count: "4 required" });
    expect(page.count?.words).toBe("2 of 4 here · 1 excused");
    expect(page.attendanceAction).toBe("Take attendance");
    // One of the four has no mark yet.
    expect(page.attendanceComplete).toBe(false);
  });

  it("reads and changes nothing while the chapter is chat only (#8877)", () => {
    state.now = DURING;
    state.chatOnly = true;
    state.permissions = ["events:update"];
    state.event = event({
      can_take_attendance: true,
      can_decide_excuses: true,
    });
    const page = ready();
    expect(state.enabled.roster).toBe(false);
    expect(page.attendanceAction).toBeNull();
    expect(page.canEdit).toBe(false);
    expect(page.myExcuse).toEqual({ kind: "none" });
  });

  it("says attendance is complete once everyone invited has a mark (#8045)", () => {
    state.now = DURING;
    state.event = event({ can_take_attendance: true });
    const marked = [
      rosterRow("a", "PRESENT"),
      rosterRow("b", "LATE"),
      rosterRow("c", "EXCUSED"),
      rosterRow("d", "ABSENT"),
    ];
    state.roster = { data: { rows: marked }, isError: false };
    expect(ready().attendanceComplete).toBe(true);
    // Marking stays possible in People: the action is still theirs.
    expect(ready().attendanceAction).toBe("Take attendance");

    // A list still on its way, or with nobody invited, isn't known done.
    state.roster = { data: undefined, isError: false };
    expect(ready().attendanceComplete).toBe(false);
    state.roster = { data: { rows: [] }, isError: false };
    expect(ready().attendanceComplete).toBe(false);
  });

  it("draws a listed event, and says nothing of attendance until its own read answers (#7607)", () => {
    // Calendar's row has no `can_take_attendance`, which is not a no.
    const { can_take_attendance, can_decide_excuses, ...listed } = event();
    void can_take_attendance;
    void can_decide_excuses;
    state.event = listed;
    state.fromList = true;
    state.permissions = ["events:view_attendance"];
    // Before check-in opens the list is Who's coming for everyone.
    expect(ready().people?.kind).toBe("invitees");

    for (const now of [DURING, END.getTime() + 60 * 60_000]) {
      state.now = now;
      const page = ready();
      expect(page.event.name).toBe("Chapter");
      expect(state.enabled).toEqual({
        roster: false,
        excuses: false,
        attendance: false,
      });
      expect(page.people).toBeNull();
      expect(page.count).toBeNull();
    }
  });

  it("offers Start now on the event as read, never on the row", () => {
    state.now = START.getTime() - 60 * 60_000;
    state.permissions = ["events:update"];
    state.fromList = true;
    expect(ready().startNow).toBeNull();
    expect(ready().answered).toBe(false);
    state.fromList = false;
    expect(ready().startNow).not.toBeNull();
  });

  it("holds the live line's place until who is here is read", () => {
    state.now = DURING;
    state.event = event({ can_take_attendance: true });
    state.roster = { data: undefined, isError: false, isLoading: true };
    expect(ready()).toMatchObject({ count: null, countComing: "comingShare" });
    state.roster = {
      data: { rows: [rosterRow("a", "PRESENT")] },
      isError: false,
      isLoading: false,
    };
    expect(ready().countComing).toBeNull();
    expect(ready().count).not.toBeNull();
    // A list that failed holds nothing: People says so, with a retry.
    state.roster = { data: undefined, isError: true, isLoading: false };
    expect(ready().countComing).toBeNull();
  });

  it("holds the place of how many came until the roll is read, and not when it failed", () => {
    state.now = END.getTime() + 60 * 60_000;
    state.event = event({ can_take_attendance: true });
    const roll = (over: object) => ({
      data: undefined,
      isError: false,
      failureCount: 0,
      fetchStatus: "fetching",
      ...over,
    });
    state.roster = roll({});
    expect(ready()).toMatchObject({ count: null, countComing: "coming" });
    state.roster = roll({
      data: { rows: [rosterRow("a", "PRESENT")] },
      fetchStatus: "idle",
    });
    expect(ready().countComing).toBeNull();
    expect(ready().count).not.toBeNull();
    state.roster = roll({ isError: true, failureCount: 1 });
    expect(ready().countComing).toBeNull();
  });

  it("holds how many came from the first drawing, for who may see it", () => {
    state.now = END.getTime() + 60 * 60_000;
    state.fromList = true;
    state.permissions = ["events:view_attendance"];
    expect(ready()).toMatchObject({ count: null, countComing: "coming" });
    // Nobody is counted at an event that takes no attendance, nor for a member.
    state.event = event({ calendar_only: true });
    expect(ready().countComing).toBeNull();
    state.event = event();
    state.permissions = [];
    expect(ready().countComing).toBeNull();
  });

  it("never tells a member they aren't marked when their mark couldn't be read", () => {
    state.now = DURING;
    expect(ready().count?.words).toBe("Not marked");
    state.own = { data: undefined, isError: true };
    expect(ready().count).toBeNull();
  });

  it("keeps the event on screen when its read fails, but not one that is gone", () => {
    state.row = state.event;
    state.event = undefined;
    state.eventError = { status: 500 };
    expect(ready().event.name).toBe("Chapter");
    expect(ready().unread).not.toBeNull();
    state.eventError = { status: 404 };
    expect(renderHook(() => useEventPage("e1")).result.current).toEqual({
      status: "gone",
    });
  });

  it("gives the organizer Edit attendance after it, beside who came", () => {
    state.now = END.getTime() + 60 * 60_000;
    state.event = event({ can_take_attendance: true });
    state.roster = {
      data: { rows: [rosterRow("a", "PRESENT"), rosterRow("b", "ABSENT")] },
      isError: false,
    };
    const page = ready();
    expect(page.phase).toBe("past");
    expect(page.attendanceAction).toBe("Edit attendance");
    expect(page.count?.words).toBe("1 of 2 came");
  });

  it("doesn't say nobody came while nobody is marked", () => {
    state.now = END.getTime() + 60 * 60_000;
    state.event = event({ can_take_attendance: true });
    state.roster = {
      data: {
        rows: [rosterRow("a", "UNRECORDED"), rosterRow("b", "UNRECORDED")],
      },
      isError: false,
    };
    expect(ready().count).toBeNull();
  });

  it("gives a holder of events:view_attendance who came, read only, after it (#7897)", () => {
    state.now = END.getTime() + 60 * 60_000;
    state.permissions = ["events:view_attendance"];
    state.event = event({ can_take_attendance: false });
    state.invitees = [
      { user_id: "a", display_name: "Ann" },
      { user_id: "b", display_name: "Ben" },
    ];
    state.attendance = [{ user_id: "a", status: "LATE" }];
    const page = ready();
    expect(state.enabled.attendance).toBe(true);
    expect(state.enabled.roster).toBe(false);
    expect(page.attendanceAction).toBeNull();
    expect(page.people?.kind).toBe("roster");
    expect(
      page.people?.rows.map((row) => [row.userId, row.came, row.late]),
    ).toEqual([
      ["a", true, true],
      ["b", false, false],
    ]);
    expect(page.count?.words).toBe("1 of 2 came");
  });

  it("lists no one as missing on a calendar-only event, whatever the viewer holds", () => {
    state.now = END.getTime() + 60 * 60_000;
    state.permissions = ["*"];
    state.event = event({ can_take_attendance: false, calendar_only: true });
    const page = ready();
    expect(state.enabled.attendance).toBe(false);
    expect(page.people?.kind).toBe("invitees");
    expect(page.count).toBeNull();
  });

  it("keeps a walk-in who came on the read-only roster, as the organizer's does", () => {
    state.now = END.getTime() + 60 * 60_000;
    state.permissions = ["events:view_attendance"];
    state.event = event({ can_take_attendance: false });
    state.invitees = [{ user_id: "a", display_name: "Ann" }];
    state.members = {
      data: [
        { user_id: "a", display_name: "Ann" },
        { user_id: "w", display_name: "Walt" },
      ],
      isError: false,
    };
    state.attendance = [{ user_id: "w", status: "PRESENT" }];
    const page = ready();
    expect(page.people?.rows.map((row) => row.userId).sort()).toEqual([
      "a",
      "w",
    ]);
    expect(page.count?.words).toBe("1 of 2 came");
  });

  it("never reads who came for a member without the permission", () => {
    state.now = END.getTime() + 60 * 60_000;
    state.permissions = [];
    state.event = event({ can_take_attendance: false });
    const page = ready();
    expect(state.enabled.attendance).toBe(false);
    expect(page.people?.kind).toBe("invitees");
  });

  it("lists Who's coming in the chapter's fraternal order, no class last (#6529)", () => {
    state.classes = [{ id: "c1" }];
    state.invitees = [
      { user_id: "a", display_name: "Ann" },
      { user_id: "b", display_name: "Ben" },
      { user_id: "c", display_name: "Cal" },
    ];
    state.members = {
      data: [
        { user_id: "a", pledge_class_id: null },
        { user_id: "b", pledge_class_id: "c1", fraternal_position: 2 },
        { user_id: "c", pledge_class_id: "c1", fraternal_position: 1 },
      ],
      isError: false,
    };
    const page = ready();
    expect(page.people?.kind).toBe("invitees");
    expect(page.people?.rows.map((person) => person.userId)).toEqual([
      "c",
      "b",
      "a",
    ]);
  });

  it("lists the organizer's People in the chapter's fraternal order (#6526)", () => {
    state.now = DURING;
    state.event = event({ can_take_attendance: true });
    state.classes = [{ id: "c1" }];
    state.members = {
      data: [
        { user_id: "a", pledge_class_id: "c1", fraternal_position: 3 },
        { user_id: "b", pledge_class_id: "c1", fraternal_position: 1 },
        { user_id: "c", pledge_class_id: "c1", fraternal_position: 2 },
      ],
      isError: false,
    };
    state.roster = {
      data: {
        rows: [
          rosterRow("a", null),
          rosterRow("b", null),
          rosterRow("c", null),
        ],
      },
      isError: false,
    };
    const page = ready();
    expect(page.people?.rows.map((person) => person.userId)).toEqual([
      "b",
      "c",
      "a",
    ]);
  });

  it("reads the excuses only for whoever the server says decides them", () => {
    state.event = event({ can_decide_excuses: true });
    state.permissions = ["events:update"];
    state.excuses = [
      {
        user_id: "x",
        display_name: "Dev",
        reason: "Family",
        status: "PENDING",
        created_at: START.toISOString(),
        decided_by: null,
        decided_at: null,
      },
    ];
    const page = ready();
    expect(state.enabled.excuses).toBe(true);
    expect(page.excuses).toMatchObject({ toDecide: 1 });
    expect(page.canEdit).toBe(true);
  });

  // Paul, 2026-12-16: whoever made the event edits it without events:update.
  it("gives whoever made the event Edit and Start now, and nobody else", () => {
    state.permissions = ["members:view", "events:create"];
    state.event = event({ created_by: "me", is_mandatory: false });
    expect(ready().canEdit).toBe(true);
    // Start now, in the two hours before it, is an edit of its start.
    state.now = START.getTime() - 30 * 60_000;
    expect(ready().startNow).not.toBeNull();
    state.event = event({ created_by: "someone-else" });
    expect(ready().canEdit).toBe(false);
    expect(ready().startNow).toBeNull();
  });

  it("says the people couldn't be read rather than loading forever", () => {
    state.now = DURING;
    state.event = event({ can_take_attendance: true });
    state.roster = { data: undefined, isError: true };
    const page = ready();
    expect(page.people).toBeNull();
    expect(page.peopleFailed).not.toBeNull();
  });

  it("calls a 404 gone, whether or not it was read before", () => {
    state.eventError = Object.assign(new Error("nope"), { status: 404 });
    const { result, rerender } = renderHook(() => useEventPage("e1"));
    expect(result.current.status).toBe("gone");
    state.event = undefined;
    rerender();
    expect(result.current.status).toBe("gone");
  });
});
