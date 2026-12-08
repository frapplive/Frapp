import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { components } from "@repo/api-sdk";
import {
  findTakeAttendanceNames,
  markedWhen,
  nextMark,
  rollCallComparator,
  TAKE_ATTENDANCE_WORDS,
  takeAttendanceGroups,
  takeAttendanceLine,
  takeAttendanceTally,
  useTakeAttendancePage,
} from "./take-attendance-page";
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
  excuse: null,
  ...over,
});

const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute);
const NOW = at(6, 19, 10);

const vowels = ["Ash", "Bea", "Cal", "Dov", "Eli", "Fen", "Gus", "Hal", "Ivo", "Jun"];
/** Fifty members: five classes of ten, numbered, plus no-number stragglers. */
function chapter() {
  const classes = ["c1", "c2", "c3", "c4", "c5"].map((id) => ({ id }));
  const members = Array.from({ length: 50 }, (_, index) => ({
    user_id: `u${index}`,
    display_name: `${vowels[index % 10]} Member${String(49 - index).padStart(2, "0")}`,
    pledge_class_id: index < 45 ? classes[Math.floor(index / 10)]!.id : null,
    order_number: index < 45 ? index + 1 : null,
  }));
  const rows = members.map((member) => row(member.user_id, member.display_name));
  return { classes, members, rows };
}

describe("rollCallComparator (#6526)", () => {
  it("reads in fraternal order, with no-number members last by name", () => {
    const { classes, members, rows } = chapter();
    const sorted = [...rows].reverse().sort(rollCallComparator(members, classes));
    expect(sorted.slice(0, 3).map((entry) => entry.user_id)).toEqual([
      "u0",
      "u1",
      "u2",
    ]);
    expect(sorted[44]!.user_id).toBe("u44");
    const tail = sorted.slice(45).map((entry) => entry.display_name);
    expect(tail).toEqual([...tail].sort((a, b) => a.localeCompare(b)));
  });

  it("keeps name order in a chapter with no classes or numbers", () => {
    const members = [
      { user_id: "a", display_name: "Zed", pledge_class_id: null, order_number: null },
      { user_id: "b", display_name: "Amy", pledge_class_id: null, order_number: null },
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
      { user_id: "a", display_name: "Zed", pledge_class_id: "c1", order_number: 1 },
    ];
    const sorted = [row("gone", "Aaron"), row("a", "Zed")].sort(
      rollCallComparator(members, classes),
    );
    expect(sorted.map((entry) => entry.user_id)).toEqual(["a", "gone"]);
  });
});

describe("takeAttendanceGroups", () => {
  it("splits Not marked and Marked, each keeping the roll call's order", () => {
    const { classes, members, rows } = chapter();
    rows[3] = { ...rows[3]!, status: "PRESENT", marked_by: VIEWER };
    rows[1] = { ...rows[1]!, status: "LATE", marked_by: "o", marked_by_name: "Officer" };
    rows[2] = { ...rows[2]!, status: "ABSENT" };
    const groups = takeAttendanceGroups(
      { event_id: "e", closed: false, counts: {} as Roster["counts"], rows },
      rollCallComparator(members, classes),
      VIEWER,
      NOW,
    );
    expect(groups.marked.map((person) => person.userId)).toEqual(["u1", "u3"]);
    expect(groups.notMarked[0]!.userId).toBe("u0");
    expect(groups.notMarked[1]!.userId).toBe("u2");
    expect(groups.notMarked).toHaveLength(48);
    expect(groups.markAllIds).toHaveLength(48);
    expect(groups.order.slice(0, 4)).toEqual(["u0", "u1", "u2", "u3"]);
    expect(groups.total).toBe(50);
  });

  it("names the viewer's own row You, and keeps their name to find", () => {
    const groups = takeAttendanceGroups(
      {
        event_id: "e",
        closed: false,
        counts: {} as Roster["counts"],
        rows: [row(VIEWER, "Elias Brandt", { status: "PRESENT", marked_by: VIEWER })],
      },
      rollCallComparator(null, null),
      VIEWER,
      NOW,
    );
    expect(groups.marked[0]!.name).toBe("You");
    expect(groups.marked[0]!.fullName).toBe("Elias Brandt");
  });

  it("shows someone no longer invited only while they hold a mark that can be cleared", () => {
    const groups = takeAttendanceGroups(
      {
        event_id: "e",
        closed: false,
        counts: {} as Roster["counts"],
        rows: [
          row("gone-marked", "A", { invited: false, status: "PRESENT" }),
          row("gone-absent", "B", { invited: false, status: "ABSENT" }),
          row("gone-none", "C", { invited: false }),
        ],
      },
      rollCallComparator(null, null),
      VIEWER,
      NOW,
    );
    // Their Here can be cleared; an ABSENT can't, so it would be a dead row.
    expect(groups.total).toBe(1);
    expect(groups.notMarked).toEqual([]);
    expect(groups.markAllIds).toEqual([]);
    expect(groups.marked[0]!.invited).toBe(false);
  });
});

describe("takeAttendanceTally", () => {
  it("says the board's line, leaving out what is none", () => {
    const rows = [
      ...Array.from({ length: 38 }, (_, i) => row(`h${i}`, "x", { status: "PRESENT" })),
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
        row("a", "A", { status: "PRESENT", marked_by: VIEWER, marked_at: NOW.toISOString() }),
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
    expect(takeAttendanceLine(row("a", "A", { status: "ABSENT" }), VIEWER, NOW)?.text).toBe(
      "Counted absent",
    );
    expect(
      takeAttendanceLine(
        row("a", "A", { status: "PRESENT", check_in_time: at(6, 18, 50).toISOString() }),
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
    expect(markedWhen(at(6, 19, 9, ).toISOString(), NOW)).toMatch(/^at 7:09/);
    expect(markedWhen(new Date(NOW.getTime() - 20_000).toISOString(), NOW)).toBe("just now");
    expect(markedWhen(at(5, 8).toISOString(), NOW)).toMatch(/^yesterday at 8\sAM$/);
    expect(markedWhen(at(3, 8).toISOString(), NOW)).toBe("on Thursday");
    expect(markedWhen(at(1, 8).toISOString(), NOW)).toBe("on Tuesday");
    expect(markedWhen(new Date(2026, 10, 3, 8).toISOString(), NOW)).toBe(
      "on November 3",
    );
    expect(markedWhen(null, NOW)).toBeNull();
  });
});

describe("findTakeAttendanceNames", () => {
  it("finds across both groups, in the roll call's order, accents folded", () => {
    const groups = takeAttendanceGroups(
      {
        event_id: "e",
        closed: false,
        counts: {} as Roster["counts"],
        rows: [
          row("a", "José Ruiz", { status: "PRESENT" }),
          row("b", "Joe Hart"),
          row("c", "Amy Long"),
        ],
      },
      rollCallComparator(null, null),
      VIEWER,
      NOW,
    );
    const found = findTakeAttendanceNames(groups, "jo");
    expect(found?.map((person) => person.userId)).toEqual(["b", "a"]);
    expect(findTakeAttendanceNames(groups, "jose")?.[0]?.userId).toBe("a");
    expect(findTakeAttendanceNames(groups, "  ")).toBeNull();
    expect(TAKE_ATTENDANCE_WORDS.matches(3, 50)).toBe("3 names of 50");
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
// viewer is fixed, and the roster, members and classes come from the
// stubbed client.
const eventPage = vi.hoisted(() => ({ current: {} as unknown }));
vi.mock("./event-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./event-page")>()),
  useEventPage: () => eventPage.current,
}));
vi.mock("./use-user", () => ({ useViewerUserId: () => VIEWER }));

const ok = <T,>(data: T) => ({ data, response: { ok: true, status: 200 } });

describe("useTakeAttendancePage", () => {
  const event = { id: "e1", name: "Chapter" };
  const roster: Roster = {
    event_id: "e1",
    closed: false,
    counts: { here: 0, late: 0, excused: 0, absent: 0, not_marked: 2 },
    rows: [row("a", "Amy"), row("b", "Ben")],
  };

  beforeEach(() => {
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
        if (path === "/v1/events/{eventId}/attendance/roster") return ok(roster);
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
    const wrapper = createHookWrapper({ client: stub, queryClient, chapterId: "ch" });
    const hook = renderHook(() => useTakeAttendancePage("e1", report), { wrapper });
    return { ...hook, queryClient, report };
  }

  it("is closed to someone who doesn't take the event's attendance", () => {
    eventPage.current = { ...(eventPage.current as object), canTakeAttendance: false };
    const stub = client();
    const { result } = render(stub);
    expect(result.current.status).toBe("closed");
    expect(stub.GET).not.toHaveBeenCalled();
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
      () => new Promise((resolve) => {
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
      { params: { path: { eventId: "e1", userId: "a" } }, body: { status: "PRESENT" } },
    );
    if (result.current.status !== "ready") throw new Error("not ready");
    expect(result.current.groups.marked.map((p) => p.userId)).toEqual(["a"]);
    expect(result.current.groups.marked[0]!.line?.text).toBe(
      "Marked here by you just now",
    );

    await act(async () => {
      settle(ok(row("a", "Amy", { status: "PRESENT", marked_by: VIEWER, marked_by_name: "Eli" })));
    });
    const kept = queryClient.getQueryData<Roster>(takeAttendanceKeys.roster("e1"));
    expect(kept?.rows.find((entry) => entry.user_id === "a")?.status).toBe("PRESENT");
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
    expect(report).toHaveBeenCalledWith("This member isn't on this event's list.");
    if (result.current.status !== "ready") throw new Error("not ready");
    expect(result.current.groups.marked).toEqual([]);
  });

  it("marks everyone unmarked here at once, and says who it left", async () => {
    let settle: (value: unknown) => void = () => {};
    const post = vi.fn(
      () => new Promise((resolve) => {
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
    expect(result.current.groups.notMarked).toEqual([]);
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
    const rows = new Map(roster.rows.map((entry) => [entry.user_id, { ...entry }]));
    const waiting: Array<{
      userIds: string[];
      status: Row["status"];
      answer: (fail?: number) => Promise<void>;
    }> = [];
    const failed = (status: number) => ({
      error: { statusCode: status, code: "server.error" },
      response: { ok: false, status },
    });
    const wait = (userIds: string[], status: Row["status"], body: () => unknown) =>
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
          (_path: string, init: { params: { path: { userId: string } }; body: { status: Row["status"] } }) =>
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
      ? current.groups.marked.map((person) => person.userId)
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
      expect(report).toHaveBeenCalledWith(TAKE_ATTENDANCE_WORDS.markFailed),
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
      expect(report).toHaveBeenCalledWith(TAKE_ATTENDANCE_WORDS.markAllFailed),
    );
    expect(markedIds(result.current)).toEqual([]);
  });

  it("reads in the chapter's fraternal order (#6526)", async () => {
    const fake = server({
      classes: [{ id: "c1" }],
      members: [
        { user_id: "a", display_name: "Amy", pledge_class_id: "c1", order_number: 2 },
        { user_id: "b", display_name: "Ben", pledge_class_id: "c1", order_number: 1 },
      ],
    });
    const { result } = render(fake.stub as never);
    await waitFor(() => expect(result.current.status).toBe("ready"));
    if (result.current.status !== "ready") throw new Error("not ready");
    expect(result.current.groups.notMarked.map((person) => person.userId)).toEqual([
      "b",
      "a",
    ]);
  });
});
