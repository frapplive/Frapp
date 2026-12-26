import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { components } from "@repo/api-sdk";
import { fraternalRank } from "./fraternal-order";
import {
  findTakeAttendanceNames,
  markedWhen,
  nextMark,
  rollCallComparator,
  TAKE_ATTENDANCE_WORDS,
  takeAttendanceLine,
  takeAttendanceList,
  takeAttendanceShown,
  takeAttendanceTally,
  useTakeAttendancePage,
} from "./take-attendance-page";
import type { StudyWeekRead } from "./study-hours";
import { studyMarkingGroups } from "./study-marking";
import { takeAttendanceKeys } from "./use-take-attendance";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

/**
 * Take / Edit attendance's model (3A7, #7006; R3Attend, R3Phones), which web
 * and the phone both draw, and the roll call's order (#6526). Rows are the
 * API's own shape; the 50-member chapter is made-up names.
 */

type Row = components["schemas"]["AttendanceRosterRowDto"];
type Roster = components["schemas"]["AttendanceRosterDto"];

const VIEWER = "viewer";

const row = (userId: string, name: string, over: Partial<Row> = {}): Row => ({
  user_id: userId,
  display_name: name,
  avatar_url: null,
  invited: true,
  required: true,
  status: null,
  marked_by: null,
  marked_by_name: null,
  marked_at: null,
  check_in_time: null,
  study_minutes: null,
  excuse: null,
  ...over,
});

const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute);
const NOW = at(6, 19, 10);

const vowels = [
  "Ash",
  "Bea",
  "Cal",
  "Dov",
  "Eli",
  "Fen",
  "Gus",
  "Hal",
  "Ivo",
  "Jun",
];
/**
 * Fifty members: five classes of ten (the last with five), each placed in
 * its class, plus five with no class.
 */
function chapter() {
  const classes = ["c1", "c2", "c3", "c4", "c5"].map((id) => ({ id }));
  const members = Array.from({ length: 50 }, (_, index) => ({
    user_id: `u${index}`,
    display_name: `${vowels[index % 10]} Member${String(49 - index).padStart(2, "0")}`,
    pledge_class_id: index < 45 ? classes[Math.floor(index / 10)]!.id : null,
    fraternal_position: index < 45 ? (index % 10) + 1 : null,
  }));
  const rows = members.map((member) =>
    row(member.user_id, member.display_name),
  );
  return { classes, members, rows };
}

describe("rollCallComparator (#6526, #6529)", () => {
  it("reads in fraternal order, with no-class members last by name", () => {
    const { classes, members, rows } = chapter();
    const sorted = [...rows]
      .reverse()
      .sort(rollCallComparator(members, classes));
    expect(sorted.slice(0, 3).map((entry) => entry.user_id)).toEqual([
      "u0",
      "u1",
      "u2",
    ]);
    expect(sorted[44]!.user_id).toBe("u44");
    // A to Z by last name.
    const tail = sorted
      .slice(45)
      .map((entry) => entry.display_name!.split(" ")[1]!);
    expect(tail).toEqual([...tail].sort((a, b) => a.localeCompare(b)));
  });

  it("keeps name order in a chapter with no classes or numbers", () => {
    const members = [
      {
        user_id: "a",
        display_name: "Zed",
        pledge_class_id: null,
        fraternal_position: null,
      },
      {
        user_id: "b",
        display_name: "Amy",
        pledge_class_id: null,
        fraternal_position: null,
      },
    ];
    const sorted = [row("a", "Zed"), row("b", "Amy")].sort(
      rollCallComparator(members, []),
    );
    expect(sorted.map((entry) => entry.display_name)).toEqual(["Amy", "Zed"]);
  });

  it("reads by name when the member or class read failed", () => {
    const sorted = [row("a", "Zed"), row("b", "Amy")].sort(
      rollCallComparator(null, null),
    );
    expect(sorted.map((entry) => entry.display_name)).toEqual(["Amy", "Zed"]);
  });

  it("puts someone who left the chapter with the unnumbered", () => {
    const classes = [{ id: "c1" }];
    const members = [
      {
        user_id: "a",
        display_name: "Zed",
        pledge_class_id: "c1",
        fraternal_position: 1,
      },
    ];
    const sorted = [row("gone", "Aaron"), row("a", "Zed")].sort(
      rollCallComparator(members, classes),
    );
    expect(sorted.map((entry) => entry.user_id)).toEqual(["a", "gone"]);
  });
});

const emptyRoster = (rows: Row[]): Roster => ({
  event_id: "e",
  closed: false,
  counts: {} as Roster["counts"],
  study_minutes: null,
  rows,
});

describe("takeAttendanceList (#6529)", () => {
  it("is one list in fraternal order, each row led by its place, marked or not", () => {
    const { classes, members, rows } = chapter();
    rows[3] = { ...rows[3]!, status: "PRESENT", marked_by: VIEWER };
    rows[1] = {
      ...rows[1]!,
      status: "LATE",
      marked_by: "o",
      marked_by_name: "Officer",
    };
    rows[2] = { ...rows[2]!, status: "ABSENT" };
    const list = takeAttendanceList(
      emptyRoster([...rows].reverse()),
      rollCallComparator(members, classes),
      fraternalRank(members, classes),
      VIEWER,
      NOW,
    );
    expect(list.people.slice(0, 4).map((person) => person.userId)).toEqual([
      "u0",
      "u1",
      "u2",
      "u3",
    ]);
    expect(list.people.slice(0, 4).map((person) => person.place)).toEqual([
      1, 2, 3, 4,
    ]);
    expect(list.people[44]!.place).toBe(45);
    expect(list.numbered).toBe(true);
    expect(list.total).toBe(50);
    // Unmarked counts the absent too; Mark all here sends the same.
    expect(list.notMarked).toBe(48);
    expect(list.markAllIds).toHaveLength(48);
  });

  it("puts members with no class last, A to Z by last name, with no number", () => {
    const classes = [{ id: "c1" }];
    const members = [
      { user_id: "z", display_name: "Amy Zane", pledge_class_id: null },
      { user_id: "b", display_name: "Zed Barr", pledge_class_id: null },
      {
        user_id: "a",
        display_name: "Kim Ode",
        pledge_class_id: "c1",
        fraternal_position: 1,
      },
    ];
    const list = takeAttendanceList(
      emptyRoster([
        row("z", "Amy Zane"),
        row("b", "Zed Barr"),
        row("a", "Kim Ode"),
      ]),
      rollCallComparator(members, classes),
      fraternalRank(members, classes),
      VIEWER,
      NOW,
    );
    expect(list.people.map((person) => [person.userId, person.place])).toEqual([
      ["a", 1],
      ["b", null],
      ["z", null],
    ]);
  });

  it("reads A to Z with no numbers in a chapter that keeps no classes", () => {
    const list = takeAttendanceList(
      emptyRoster([row("a", "Zed"), row("b", "Amy")]),
      rollCallComparator([], []),
      null,
      VIEWER,
      NOW,
    );
    expect(list.people.map((person) => person.fullName)).toEqual([
      "Amy",
      "Zed",
    ]);
    expect(list.people.every((person) => person.place === null)).toBe(true);
    expect(list.numbered).toBe(false);
  });

  it("names the viewer's own row You, and keeps their name to find", () => {
    const list = takeAttendanceList(
      emptyRoster([
        row(VIEWER, "Elias Brandt", { status: "PRESENT", marked_by: VIEWER }),
      ]),
      rollCallComparator(null, null),
      null,
      VIEWER,
      NOW,
    );
    expect(list.people[0]!.name).toBe("You");
    expect(list.people[0]!.fullName).toBe("Elias Brandt");
  });

  it("shows someone no longer invited only while they hold a mark that can be cleared", () => {
    const list = takeAttendanceList(
      emptyRoster([
        row("gone-marked", "A", { invited: false, status: "PRESENT" }),
        row("gone-absent", "B", { invited: false, status: "ABSENT" }),
        row("gone-none", "C", { invited: false }),
      ]),
      rollCallComparator(null, null),
      null,
      VIEWER,
      NOW,
    );
    // Their Here can be cleared; an ABSENT can't, so it would be a dead row.
    expect(list.total).toBe(1);
    expect(list.notMarked).toBe(0);
    expect(list.markAllIds).toEqual([]);
    expect(list.people[0]!.invited).toBe(false);
  });
});

describe("takeAttendanceShown", () => {
  const list = takeAttendanceList(
    emptyRoster([
      row("a", "Amy", { status: "PRESENT" }),
      row("b", "Ben"),
      row("c", "Cal", { status: "LATE" }),
      row("d", "Dov", { status: "ABSENT" }),
    ]),
    rollCallComparator(null, null),
    null,
    VIEWER,
    NOW,
  );

  it("shows everyone, or only the unmarked, in the list's order", () => {
    expect(takeAttendanceShown(list, "everyone").map((p) => p.userId)).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
    expect(
      takeAttendanceShown(list, "not_marked").map((p) => p.userId),
    ).toEqual(["b", "d"]);
  });

  it("keeps a row marked during this visit in its place under Unmarked", () => {
    expect(
      takeAttendanceShown(list, "not_marked", new Set(["a"])).map(
        (p) => p.userId,
      ),
    ).toEqual(["a", "b", "d"]);
  });
});

describe("takeAttendanceTally", () => {
  it("says the board's line, leaving out what is none", () => {
    const rows = [
      ...Array.from({ length: 38 }, (_, i) =>
        row(`h${i}`, "x", { status: "PRESENT" }),
      ),
      row("l", "x", { status: "LATE" }),
      row("e", "x", { status: "EXCUSED" }),
      ...Array.from({ length: 10 }, (_, i) => row(`n${i}`, "x")),
    ];
    expect(takeAttendanceTally(rows)).toBe(
      "38 here · 1 late · 1 excused · 10 not marked",
    );
    expect(takeAttendanceTally([row("a", "x", { status: "ABSENT" })])).toBe(
      "0 here · 1 absent",
    );
  });
});

describe("takeAttendanceLine", () => {
  it("says an excuse that waits, in the warning tone", () => {
    const line = takeAttendanceLine(
      row("a", "A", {
        excuse: {
          status: "PENDING",
          reason: "Away for a family event",
          created_at: at(5, 9).toISOString(),
          decided_by: null,
          decided_by_name: null,
          decided_at: null,
        },
      }),
      VIEWER,
      NOW,
    );
    expect(line).toEqual({
      text: "Asked to be excused · Away for a family event",
      tone: "warn",
    });
  });

  it("says who marked and when", () => {
    expect(
      takeAttendanceLine(
        row("a", "A", {
          status: "PRESENT",
          marked_by: VIEWER,
          marked_at: NOW.toISOString(),
        }),
        VIEWER,
        NOW,
      )?.text,
    ).toBe("Marked here by you just now");
    expect(
      takeAttendanceLine(
        row("a", "A", {
          status: "LATE",
          marked_by: "o",
          marked_by_name: "Tess Vaughn",
          marked_at: at(6, 19, 2).toISOString(),
        }),
        VIEWER,
        NOW,
      )?.text,
    ).toMatch(/^Marked late by Tess Vaughn at 7:02\sPM$/);
  });

  it("says an approved excuse's decider", () => {
    expect(
      takeAttendanceLine(
        row("a", "A", {
          status: "EXCUSED",
          excuse: {
            status: "APPROVED",
            reason: "x",
            created_at: at(2, 9).toISOString(),
            decided_by: "o",
            decided_by_name: "Tess Vaughn",
            decided_at: at(3, 10).toISOString(),
          },
        }),
        VIEWER,
        NOW,
      )?.text,
    ).toBe("Excused · Approved by Tess Vaughn on Thursday");
  });

  it("says counted absent, and a member's own check-in", () => {
    expect(
      takeAttendanceLine(row("a", "A", { status: "ABSENT" }), VIEWER, NOW)
        ?.text,
    ).toBe("Counted absent");
    expect(
      takeAttendanceLine(
        row("a", "A", {
          status: "PRESENT",
          check_in_time: at(6, 18, 50).toISOString(),
        }),
        VIEWER,
        NOW,
      )?.text,
    ).toMatch(/^Checked in at 6:50\sPM$/);
  });

  it("says nothing for an unmarked member with no excuse", () => {
    expect(takeAttendanceLine(row("a", "A"), VIEWER, NOW)).toBeNull();
  });
});

describe("markedWhen", () => {
  it("reads just now, today, yesterday, the week and further off", () => {
    expect(markedWhen(at(6, 19, 9).toISOString(), NOW)).toMatch(/^at 7:09/);
    expect(
      markedWhen(new Date(NOW.getTime() - 20_000).toISOString(), NOW),
    ).toBe("just now");
    expect(markedWhen(at(5, 8).toISOString(), NOW)).toMatch(
      /^yesterday at 8\sAM$/,
    );
    expect(markedWhen(at(3, 8).toISOString(), NOW)).toBe("on Thursday");
    expect(markedWhen(at(1, 8).toISOString(), NOW)).toBe("on Tuesday");
    expect(markedWhen(new Date(2026, 10, 3, 8).toISOString(), NOW)).toBe(
      "on November 3",
    );
    expect(markedWhen(null, NOW)).toBeNull();
  });
});

describe("findTakeAttendanceNames", () => {
  it("finds across everyone, in the roll call's order, accents folded", () => {
    const list = takeAttendanceList(
      emptyRoster([
        row("a", "José Ruiz", { status: "PRESENT" }),
        row("b", "Joe Hart"),
        row("c", "Amy Long"),
      ]),
      rollCallComparator(null, null),
      null,
      VIEWER,
      NOW,
    );
    const found = findTakeAttendanceNames(list, "jo");
    expect(found?.map((person) => person.userId)).toEqual(["b", "a"]);
    expect(findTakeAttendanceNames(list, "jose")?.[0]?.userId).toBe("a");
    expect(findTakeAttendanceNames(list, "  ")).toBeNull();
    expect(TAKE_ATTENDANCE_WORDS.matches(3, 50)).toBe("3 names of 50");
    expect(TAKE_ATTENDANCE_WORDS.find).toBe("Find a name or number");
  });

  it("finds a member by their place, with or without #", () => {
    const { classes, members, rows } = chapter();
    const list = takeAttendanceList(
      emptyRoster(rows),
      rollCallComparator(members, classes),
      fraternalRank(members, classes),
      VIEWER,
      NOW,
    );
    expect(findTakeAttendanceNames(list, "12")?.map((p) => p.userId)).toEqual([
      "u11",
    ]);
    expect(findTakeAttendanceNames(list, "#12")?.map((p) => p.userId)).toEqual([
      "u11",
    ]);
    expect(findTakeAttendanceNames(list, "99")).toEqual([]);
  });
});

describe("nextMark", () => {
  it("clears with a tap on the held choice", () => {
    expect(nextMark("PRESENT", "PRESENT")).toBeNull();
    expect(nextMark("PRESENT", "LATE")).toBe("LATE");
    expect(nextMark(null, "EXCUSED")).toBe("EXCUSED");
  });
});

// The hook: the event page's read is mocked (its own spec covers it), the
// viewer is fixed with what they may do set by each spec, and the roster,
// members and classes come from the stubbed client.
const eventPage = vi.hoisted(() => ({ current: {} as unknown }));
const permissions = vi.hoisted(() => ({ current: {} as unknown }));
vi.mock("./event-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./event-page")>()),
  useEventPage: () => eventPage.current,
}));
vi.mock("./use-user", () => ({
  useViewerUserId: () => VIEWER,
  useMyPermissions: () => permissions.current,
}));

const ok = <T,>(data: T) => ({ data, response: { ok: true, status: 200 } });

describe("useTakeAttendancePage", () => {
  const event = {
    id: "e1",
    name: "Chapter",
    start_time: at(6, 18).toISOString(),
  };
  const roster: Roster = {
    event_id: "e1",
    closed: false,
    counts: { here: 0, late: 0, excused: 0, absent: 0, not_marked: 2 },
    study_minutes: null,
    rows: [row("a", "Amy"), row("b", "Ben")],
  };

  beforeEach(() => {
    // Still being read: only an event that counts study hours waits for them.
    permissions.current = { data: undefined, isError: false };
    eventPage.current = {
      status: "ready",
      event,
      phase: "live",
      when: "Today",
      canTakeAttendance: true,
    };
  });

  function client(put = vi.fn(), post = vi.fn()) {
    return {
      GET: vi.fn(async (path: string) => {
        if (path === "/v1/events/{eventId}/attendance/roster")
          return ok(roster);
        if (path === "/v1/members") return ok([]);
        if (path === "/v1/pledge-classes") return ok([]);
        throw new Error(`unexpected ${path}`);
      }),
      PUT: put,
      POST: post,
    };
  }

  function render(stub: ReturnType<typeof client>, report = vi.fn()) {
    const queryClient = createTestQueryClient();
    const wrapper = createHookWrapper({
      client: stub,
      queryClient,
      chapterId: "ch",
    });
    const hook = renderHook(() => useTakeAttendancePage("e1", report), {
      wrapper,
    });
    return { ...hook, queryClient, report };
  }

  it("is closed to someone who doesn't take the event's attendance", () => {
    eventPage.current = {
      ...(eventPage.current as object),
      canTakeAttendance: false,
    };
    const stub = client();
    const { result } = render(stub);
    expect(result.current.status).toBe("closed");
    // The space's own read says whether it is a chapter; nothing else goes out.
    expect(stub.GET.mock.calls.map(([path]) => path)).toEqual([
      "/v1/chapters/current",
    ]);
  });

  it("is closed before check-in opens", () => {
    eventPage.current = { ...(eventPage.current as object), phase: "upcoming" };
    const { result } = render(client());
    expect(result.current.status).toBe("closed");
  });

  it("is Edit attendance once the event is over", async () => {
    eventPage.current = { ...(eventPage.current as object), phase: "past" };
    const { result } = render(client());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    if (result.current.status !== "ready") throw new Error("not ready");
    expect(result.current.title).toBe("Edit attendance");
  });

  it("shows a mark at once, then keeps the server's row", async () => {
    let settle: (value: unknown) => void = () => {};
    const put = vi.fn(
      () =>
        new Promise((resolve) => {
          settle = resolve;
        }),
    );
    const { result, queryClient } = render(client(put));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    if (result.current.status !== "ready") throw new Error("not ready");
    expect(result.current.title).toBe("Take attendance");

    act(() => {
      if (result.current.status === "ready") result.current.tap("a", "PRESENT");
    });
    await waitFor(() => expect(put).toHaveBeenCalled());
    expect(put).toHaveBeenCalledWith(
      "/v1/events/{eventId}/attendance/marks/{userId}",
      {
        params: { path: { eventId: "e1", userId: "a" } },
        body: { status: "PRESENT" },
      },
    );
    if (result.current.status !== "ready") throw new Error("not ready");
    expect(markedIds(result.current)).toEqual(["a"]);
    expect(result.current.list.people[0]!.line?.text).toBe(
      "Marked here by you just now",
    );

    await act(async () => {
      settle(
        ok(
          row("a", "Amy", {
            status: "PRESENT",
            marked_by: VIEWER,
            marked_by_name: "Eli",
          }),
        ),
      );
    });
    const kept = queryClient.getQueryData<Roster>(
      takeAttendanceKeys.roster("e1"),
    );
    expect(kept?.rows.find((entry) => entry.user_id === "a")?.status).toBe(
      "PRESENT",
    );
  });

  it("clears with a tap on the held mark", async () => {
    const put = vi.fn(async () => ok(row("a", "Amy")));
    const stub = client(put);
    const { result, queryClient } = render(stub);
    await waitFor(() => expect(result.current.status).toBe("ready"));
    await act(async () => {
      queryClient.setQueryData<Roster>(takeAttendanceKeys.roster("e1"), {
        ...roster,
        rows: [row("a", "Amy", { status: "LATE" }), row("b", "Ben")],
      });
    });
    await waitFor(() => expect(markedIds(result.current)).toEqual(["a"]));
    act(() => {
      if (result.current.status === "ready") result.current.tap("a", "LATE");
    });
    await waitFor(() => expect(put).toHaveBeenCalled());
    expect(put).toHaveBeenCalledWith(expect.any(String), {
      params: { path: { eventId: "e1", userId: "a" } },
      body: { status: null },
    });
  });

  it("puts the row back and says why when the mark is refused", async () => {
    const put = vi.fn(async () => ({
      error: {
        statusCode: 403,
        code: "attendance.mark.not_invited",
        message: "This member isn't on this event's list.",
      },
      response: { ok: false, status: 403 },
    }));
    const { result, report } = render(client(put));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => {
      if (result.current.status === "ready") result.current.tap("b", "EXCUSED");
    });
    await waitFor(() => expect(report).toHaveBeenCalled());
    expect(report).toHaveBeenCalledWith(
      "This member isn't on this event's list.",
      "failed",
    );
    if (result.current.status !== "ready") throw new Error("not ready");
    expect(markedIds(result.current)).toEqual([]);
  });

  it("marks everyone unmarked here at once, and says who it left", async () => {
    let settle: (value: unknown) => void = () => {};
    const post = vi.fn(
      () =>
        new Promise((resolve) => {
          settle = resolve;
        }),
    );
    const { result, report } = render(client(vi.fn(), post));
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => {
      if (result.current.status === "ready") result.current.markAllHere();
    });
    await waitFor(() => expect(post).toHaveBeenCalled());
    expect(post).toHaveBeenCalledWith(
      "/v1/events/{eventId}/attendance/marks/here",
      { params: { path: { eventId: "e1" } }, body: { user_ids: ["a", "b"] } },
    );
    if (result.current.status !== "ready") throw new Error("not ready");
    expect(result.current.list.notMarked).toBe(0);
    await act(async () => {
      settle(ok({ marked: ["a"], already_marked: 1, not_invited: 0 }));
    });
    await waitFor(() =>
      expect(report).toHaveBeenCalledWith("1 already had a mark, so kept it"),
    );
  });

  /**
   * A fake server: the roster read answers what the writes so far left,
   * and each write waits until the spec answers it, so specs can order
   * answers as a slow network does.
   */
  function server(options: { members?: unknown[]; classes?: unknown[] } = {}) {
    const rows = new Map(
      roster.rows.map((entry) => [entry.user_id, { ...entry }]),
    );
    const waiting: Array<{
      userIds: string[];
      status: Row["status"];
      answer: (fail?: number) => Promise<void>;
    }> = [];
    const failed = (status: number) => ({
      error: { statusCode: status, code: "server.error" },
      response: { ok: false, status },
    });
    const wait = (
      userIds: string[],
      status: Row["status"],
      body: () => unknown,
    ) =>
      new Promise((resolve) => {
        waiting.push({
          userIds,
          status,
          answer: async (fail?: number) => {
            if (fail) return resolve(failed(fail));
            for (const id of userIds) {
              const entry = rows.get(id)!;
              rows.set(id, { ...entry, status, marked_by: VIEWER });
            }
            resolve(ok(body()));
          },
        });
      });
    return {
      waiting,
      stub: {
        GET: vi.fn(async (path: string) => {
          if (path === "/v1/events/{eventId}/attendance/roster") {
            return ok({ ...roster, rows: [...rows.values()] });
          }
          if (path === "/v1/members") return ok(options.members ?? []);
          if (path === "/v1/pledge-classes") return ok(options.classes ?? []);
          throw new Error(`unexpected ${path}`);
        }),
        PUT: vi.fn(
          (
            _path: string,
            init: {
              params: { path: { userId: string } };
              body: { status: Row["status"] };
            },
          ) =>
            wait([init.params.path.userId], init.body.status, () =>
              rows.get(init.params.path.userId),
            ),
        ),
        POST: vi.fn((_path: string, init: { body: { user_ids: string[] } }) =>
          wait(init.body.user_ids, "PRESENT", () => ({
            marked: init.body.user_ids,
            already_marked: 0,
            not_invited: 0,
          })),
        ),
      },
    };
  }

  const markedIds = (current: ReturnType<typeof useTakeAttendancePage>) =>
    current.status === "ready"
      ? current.list.people
          .filter((person) => person.mark !== null)
          .map((person) => person.userId)
      : null;

  it("puts back an earlier tap that fails after a later one, and says why", async () => {
    const fake = server();
    const { result, report } = render(fake.stub as never);
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => {
      if (result.current.status === "ready") result.current.tap("a", "PRESENT");
    });
    act(() => {
      if (result.current.status === "ready") result.current.tap("b", "PRESENT");
    });
    await waitFor(() => expect(fake.waiting).toHaveLength(2));
    expect(markedIds(result.current)).toEqual(["a", "b"]);

    // Amy's write fails with a 500 (no refetch follows one) while Ben's waits.
    await act(async () => fake.waiting[0]!.answer(500));
    await waitFor(() =>
      expect(report).toHaveBeenCalledWith(
        TAKE_ATTENDANCE_WORDS.markFailed,
        "failed",
      ),
    );
    expect(markedIds(result.current)).toEqual(["b"]);

    await act(async () => fake.waiting[1]!.answer());
    await waitFor(() => expect(markedIds(result.current)).toEqual(["b"]));
  });

  it("keeps a later mark through the refetch an earlier one starts", async () => {
    const fake = server();
    const { result } = render(fake.stub as never);
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => {
      if (result.current.status === "ready") result.current.tap("a", "PRESENT");
    });
    act(() => {
      if (result.current.status === "ready") result.current.tap("b", "LATE");
    });
    await waitFor(() => expect(fake.waiting).toHaveLength(2));

    // Amy's write lands and refetches the list while Ben's is still out.
    const reads = fake.stub.GET.mock.calls.length;
    await act(async () => fake.waiting[0]!.answer());
    await waitFor(() =>
      expect(fake.stub.GET.mock.calls.length).toBeGreaterThan(reads),
    );
    expect(markedIds(result.current)).toEqual(["a", "b"]);

    await act(async () => fake.waiting[1]!.answer());
    await waitFor(() => expect(markedIds(result.current)).toEqual(["a", "b"]));
  });

  it("puts everyone back when Mark all here fails", async () => {
    const fake = server();
    const { result, report } = render(fake.stub as never);
    await waitFor(() => expect(result.current.status).toBe("ready"));
    act(() => {
      if (result.current.status === "ready") result.current.markAllHere();
    });
    await waitFor(() => expect(fake.waiting).toHaveLength(1));
    expect(markedIds(result.current)).toEqual(["a", "b"]);
    await act(async () => fake.waiting[0]!.answer(500));
    await waitFor(() =>
      expect(report).toHaveBeenCalledWith(
        TAKE_ATTENDANCE_WORDS.markAllFailed,
        "failed",
      ),
    );
    expect(markedIds(result.current)).toEqual([]);
  });

  it("reads in the chapter's fraternal order, each row led by its place (#6526, #6529)", async () => {
    const fake = server({
      classes: [{ id: "c1" }],
      members: [
        {
          user_id: "a",
          display_name: "Amy",
          pledge_class_id: "c1",
          fraternal_position: 2,
        },
        {
          user_id: "b",
          display_name: "Ben",
          pledge_class_id: "c1",
          fraternal_position: 1,
        },
      ],
    });
    const { result } = render(fake.stub as never);
    await waitFor(() => expect(result.current.status).toBe("ready"));
    if (result.current.status !== "ready") throw new Error("not ready");
    expect(
      result.current.shown.map((person) => [person.userId, person.place]),
    ).toEqual([
      ["b", 1],
      ["a", 2],
    ]);
  });

  it("changes a row in place on a mark, and keeps it under Unmarked until the filter is picked again", async () => {
    const fake = server();
    const { result } = render(fake.stub as never);
    await waitFor(() => expect(result.current.status).toBe("ready"));
    const ids = () =>
      result.current.status === "ready"
        ? result.current.shown.map((person) => person.userId)
        : null;

    // Everyone: the marked row stays where it was.
    act(() => {
      if (result.current.status === "ready") result.current.tap("a", "PRESENT");
    });
    expect(ids()).toEqual(["a", "b"]);

    // Unmarked: Amy is marked, so she isn't shown; Ben's mark keeps him.
    act(() => {
      if (result.current.status === "ready")
        result.current.setFilter("not_marked");
    });
    expect(ids()).toEqual(["b"]);
    act(() => {
      if (result.current.status === "ready") result.current.tap("b", "LATE");
    });
    expect(ids()).toEqual(["b"]);
    if (result.current.status !== "ready") throw new Error("not ready");
    expect(result.current.shown[0]!.mark).toBe("LATE");
    expect(result.current.list.notMarked).toBe(0);

    // Picking the filter again lets him go.
    act(() => {
      if (result.current.status === "ready")
        result.current.setFilter("not_marked");
    });
    expect(ids()).toEqual([]);
  });
});

describe("useTakeAttendancePage at an event that counts study hours (#8758)", () => {
  // Sunday, December 6, 2026: the first day of its week. Two hours long.
  const event = {
    id: "e1",
    name: "Study hall",
    start_time: at(6, 18).toISOString(),
  };
  type Ready = Extract<
    ReturnType<typeof useTakeAttendancePage>,
    { status: "ready" }
  >;
  type Week = StudyWeekRead;

  const owes = (userId: string, done: number): Week["members"][number] => ({
    user_id: userId,
    display_name: userId,
    avatar_url: null,
    owed: { kind: "weekly", minutes: 180, due_on: null, done_minutes: done },
    sessions: [],
  });
  const refused = (statusCode: number, code: string, message?: string) => ({
    error: { statusCode, code, message },
    response: { ok: false, status: statusCode },
  });

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
    permissions.current = { data: { permissions: [] }, isError: false };
    eventPage.current = {
      status: "ready",
      event,
      phase: "live",
      when: "Today",
      canTakeAttendance: true,
    };
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * The server: a mark waits for the spec's answer, and each read answers
   * what the marks so far left. `week` is what the owe read answers.
   */
  function open(
    options: {
      rows?: Row[];
      minutes?: number | null;
      week?: () => unknown;
    } = {},
  ) {
    const rows = new Map(
      (options.rows ?? [row("a", "Amy"), row("b", "Ben")]).map((entry) => [
        entry.user_id,
        entry,
      ]),
    );
    const waiting: ((answer: unknown) => void)[] = [];
    const stub = {
      GET: vi.fn<(path: string, init?: unknown) => Promise<unknown>>(
        async (path) => {
          if (path === "/v1/events/{eventId}/attendance/roster") {
            return ok({
              ...emptyRoster([...rows.values()]),
              study_minutes:
                options.minutes === undefined ? 120 : options.minutes,
            });
          }
          if (path === "/v1/members") return ok([]);
          if (path === "/v1/pledge-classes") return ok([]);
          if (path === "/v1/study-hours/week") {
            return options.week
              ? options.week()
              : ok({ week_start: "2026-12-06", members: [] });
          }
          throw new Error(`unexpected ${path}`);
        },
      ),
      PUT: vi.fn<
        (
          path: string,
          init: {
            params: { path: { userId: string } };
            body: { status: Row["status"]; study_minutes?: number };
          },
        ) => Promise<unknown>
      >(
        () =>
          new Promise((resolve) => {
            waiting.push(resolve);
          }),
      ),
    };
    const report = vi.fn();
    const queryClient = createTestQueryClient();
    const { result } = renderHook(() => useTakeAttendancePage("e1", report), {
      wrapper: createHookWrapper({
        client: stub,
        queryClient,
        chapterId: "ch",
      }),
    });
    const ready = (): Ready => {
      if (result.current.status !== "ready") throw new Error("not ready");
      return result.current;
    };
    const drawn = async () => {
      await waitFor(() => expect(result.current.status).toBe("ready"));
      return ready();
    };
    const person = (userId: string) =>
      ready().list.people.find((entry) => entry.userId === userId)!;
    const give = async (userId: string, minutes: number | null) => {
      const sent = stub.PUT.mock.calls.length;
      act(() => ready().give(userId, minutes));
      await waitFor(() => expect(stub.PUT).toHaveBeenCalledTimes(sent + 1));
      const [, init] = stub.PUT.mock.lastCall!;
      return { to: init.params.path.userId, body: init.body };
    };
    /** The oldest mark still out lands, as the server keeps it. */
    const land = () =>
      act(async () => {
        const at = stub.PUT.mock.calls.length - waiting.length;
        const [, { params, body }] = stub.PUT.mock.calls[at]!;
        const kept = {
          ...rows.get(params.path.userId)!,
          status: body.status,
          marked_by: body.status && VIEWER,
          study_minutes: body.study_minutes ?? null,
        };
        rows.set(params.path.userId, kept);
        waiting.shift()!(ok(kept));
      });
    const refuse = (answer: unknown) =>
      act(async () => waiting.shift()!(answer));
    const weeksAsked = () =>
      stub.GET.mock.calls
        .filter(([path]) => path === "/v1/study-hours/week")
        .map(
          ([, init]) =>
            (init as { params: { query: { week: string } } }).params.query.week,
        );
    return {
      result,
      stub,
      report,
      ready,
      drawn,
      person,
      give,
      land,
      refuse,
      weeksAsked,
      shown: () => ready().shown.map((entry) => entry.userId),
    };
  }

  it("gives the whole session with Here, at once", async () => {
    const page = open();
    const { study } = await page.drawn();
    expect(study).toMatchObject({ minutes: 120, thisWeek: true });

    expect(await page.give("a", study!.minutes)).toEqual({
      to: "a",
      body: { status: "PRESENT", study_minutes: 120 },
    });
    // Before the server has answered.
    expect(page.person("a")).toMatchObject({
      mark: "PRESENT",
      minutes: 120,
      length: "2 hours",
    });
    expect(page.ready().list.here).toBe(1);

    await page.land();
    await waitFor(() => expect(page.person("a").length).toBe("2 hours"));
    expect(page.person("b").minutes).toBeNull();
  });

  it("changes how long, and goes back to what stood when that is refused", async () => {
    const page = open({
      rows: [row("a", "Amy", { status: "PRESENT", study_minutes: 120 })],
    });
    await page.drawn();
    expect(await page.give("a", 90)).toEqual({
      to: "a",
      body: { status: "PRESENT", study_minutes: 90 },
    });
    expect(page.person("a").length).toBe("1 hour 30 minutes");
    await page.land();
    await waitFor(() =>
      expect(page.person("a").length).toBe("1 hour 30 minutes"),
    );

    await page.give("a", 30);
    expect(page.person("a").length).toBe("30 minutes");
    await page.refuse(refused(500, "server.error"));
    await waitFor(() =>
      expect(page.report).toHaveBeenCalledWith(
        TAKE_ATTENDANCE_WORDS.markFailed,
        "failed",
      ),
    );
    expect(page.person("a").length).toBe("1 hour 30 minutes");
  });

  it("takes the hours back with the mark, when they weren't here", async () => {
    const page = open({
      rows: [
        row("a", "Amy", { status: "PRESENT", study_minutes: 120 }),
        row("b", "Ben", { status: "PRESENT", study_minutes: 60 }),
      ],
    });
    await page.drawn();
    expect(await page.give("a", null)).toEqual({
      to: "a",
      body: { status: null },
    });
    expect(page.person("a")).toMatchObject({
      mark: null,
      minutes: null,
      length: null,
    });
    expect(page.ready().list.here).toBe(1);
  });

  it("keeps a row in place under Here until the filter is picked again", async () => {
    const page = open({
      rows: [
        row("a", "Amy", { status: "PRESENT", study_minutes: 120 }),
        row("b", "Ben", { status: "PRESENT", study_minutes: 120 }),
        row("c", "Cal"),
      ],
    });
    await page.drawn();
    act(() => page.ready().setFilter("here"));
    expect(page.shown()).toEqual(["a", "b"]);

    await page.give("a", null);
    expect(page.shown()).toEqual(["a", "b"]);
    expect(page.person("a").minutes).toBeNull();
    await page.land();
    await waitFor(() => expect(page.ready().list.here).toBe(1));
    expect(page.shown()).toEqual(["a", "b"]);

    act(() => page.ready().setFilter("here"));
    expect(page.shown()).toEqual(["b"]);
  });

  it("gives a member's own check-in no hours until a host marks them", async () => {
    const page = open({
      rows: [
        row("a", "Amy", {
          status: "PRESENT",
          check_in_time: at(6, 18, 5).toISOString(),
        }),
      ],
    });
    await page.drawn();
    expect(page.person("a")).toMatchObject({
      checkedIn: true,
      minutes: null,
      length: null,
      line: { text: expect.stringMatching(/^Checked in at 6:05\sPM$/) },
    });
    expect(page.ready().list.here).toBe(0);
    act(() => page.ready().setFilter("here"));
    expect(page.shown()).toEqual([]);

    // Here still gives them, though they are here already.
    expect((await page.give("a", 120)).body).toEqual({
      status: "PRESENT",
      study_minutes: 120,
    });
    expect(page.person("a").length).toBe("2 hours");
  });

  it("keeps Late when it changes how long they were here", async () => {
    const page = open({
      rows: [
        row("a", "Amy", {
          status: "LATE",
          marked_by: VIEWER,
          study_minutes: 120,
        }),
      ],
    });
    await page.drawn();
    expect(await page.give("a", 60)).toEqual({
      to: "a",
      body: { status: "LATE", study_minutes: 60 },
    });
    await page.land();
    expect(page.person("a")).toMatchObject({ mark: "LATE", length: "1 hour" });
  });

  it("counts, changes and clears a mark that gave no hours", async () => {
    const marked = { marked_by: VIEWER, marked_at: at(6, 18, 5).toISOString() };
    const page = open({
      rows: [
        row("a", "Amy", { status: "PRESENT", ...marked }),
        row("b", "Ben", { status: "EXCUSED", ...marked }),
        row("c", "Cal"),
      ],
    });
    await page.drawn();
    expect(page.person("a")).toMatchObject({ checkedIn: false, length: null });
    expect(page.ready().list.here).toBe(1);
    act(() => page.ready().setFilter("here"));
    expect(page.shown()).toEqual(["a"]);

    expect((await page.give("a", null)).body).toEqual({ status: null });
    await page.land();
    expect(page.person("a").mark).toBeNull();
    // Someone excused who came after all.
    expect((await page.give("b", 120)).body).toEqual({
      status: "PRESENT",
      study_minutes: 120,
    });
  });

  it("only clears someone the event no longer invites", async () => {
    const page = open({
      rows: [
        row("a", "Amy"),
        row("b", "Ben", {
          invited: false,
          status: "PRESENT",
          study_minutes: 60,
        }),
      ],
    });
    await page.drawn();
    act(() => page.ready().give("b", 120));
    expect(page.person("b").length).toBe("1 hour");
    expect(page.stub.PUT).not.toHaveBeenCalled();

    expect((await page.give("b", null)).body).toEqual({ status: null });
    // With no mark left to clear, they aren't on the list.
    expect(page.shown()).toEqual(["a"]);
  });

  it("puts who owes hours first, for a host who manages study hours", async () => {
    permissions.current = {
      data: { permissions: ["geofences:manage"] },
      isError: false,
    };
    const page = open({
      week: () => ok({ week_start: "2026-12-06", members: [owes("b", 60)] }),
    });
    const { shown, study } = await page.drawn();
    expect(page.weeksAsked()).toEqual(["2026-12-06"]);
    expect(
      studyMarkingGroups(shown, study!).map(({ title, people }) => [
        title,
        people.map((entry) => entry.name),
      ]),
    ).toEqual([
      ["Owe hours this week", ["Ben"]],
      ["Everyone else", ["Amy"]],
    ]);
  });

  it("asks for the week the event was in, when that is over", async () => {
    permissions.current = {
      data: { permissions: ["geofences:manage"] },
      isError: false,
    };
    eventPage.current = {
      ...(eventPage.current as object),
      // The night before: the last hours of the week before.
      event: { ...event, start_time: at(5, 21).toISOString() },
      phase: "past",
    };
    const page = open({
      week: () => ok({ week_start: "2026-11-29", members: [owes("b", 60)] }),
    });
    const { shown, study } = await page.drawn();
    expect(page.weeksAsked()).toEqual(["2026-11-29"]);
    expect(studyMarkingGroups(shown, study!)[0]!.title).toBe(
      "Owe hours that week",
    );
  });

  it("never asks who owes for a host who doesn't manage study hours", async () => {
    permissions.current = {
      data: { permissions: ["events:update"] },
      isError: false,
    };
    const page = open();
    const { study } = await page.drawn();
    expect(study!.owing).toBeNull();
    expect(page.weeksAsked()).toEqual([]);
  });

  it("draws the list only once it knows who owes, so no row moves", async () => {
    permissions.current = {
      data: { permissions: ["geofences:manage"] },
      isError: false,
    };
    let answer: (value: unknown) => void = () => {};
    const page = open({
      week: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    await waitFor(() => expect(page.weeksAsked()).toHaveLength(1));
    // Everything else is back.
    await act(async () => {});
    expect(page.result.current.status).toBe("loading");
    await act(async () =>
      answer(ok({ week_start: "2026-12-06", members: [owes("a", 0)] })),
    );
    expect((await page.drawn()).study!.owing!.has("a")).toBe(true);
  });

  it("draws the list without the group when who owes can't be read", async () => {
    permissions.current = {
      data: { permissions: ["geofences:manage"] },
      isError: false,
    };
    let failing = true;
    const page = open({
      week: () =>
        failing
          ? refused(500, "server.error")
          : ok({ week_start: "2026-12-06", members: [owes("b", 60)] }),
    });
    const { study } = await page.drawn();
    expect(study).toMatchObject({ minutes: 120, owing: null });

    // A mark reads it again. The rows stay as they were drawn, or the next
    // press would land on someone else.
    failing = false;
    const asked = page.weeksAsked().length;
    await page.give("a", 120);
    await page.land();
    await waitFor(() =>
      expect(page.weeksAsked().length).toBeGreaterThan(asked),
    );
    await act(async () => {});
    expect((await page.drawn()).study!.owing).toBeNull();
  });

  it("waits for nothing about study hours at any other event", async () => {
    permissions.current = { data: undefined, isError: false };
    const page = open({ minutes: null });
    expect((await page.drawn()).study).toBeNull();
    expect(page.weeksAsked()).toEqual([]);
  });
});
