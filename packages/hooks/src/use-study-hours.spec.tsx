import { useIsFetching } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { components } from "@repo/api-sdk";
import {
  STUDY_REQUIREMENT_MEMBERS_MAX,
  type EventTypeColorKey,
} from "@repo/validation";
import { useActivityStanding } from "./activity-standing";
import type { StudyRequirementsBody } from "./study-hours";
import {
  useClearStudyHours,
  useMemberStudyHours,
  useMyStudyHours,
  useNextStudySessions,
  useRefreshStudyHours,
  useRemoveStudySession,
  useSetStudyHours,
  useStartStudyTimer,
  useStopStudyTimer,
  useStudyCandidates,
  useStudyHoursSemester,
  useStudyHoursWeek,
} from "./use-study-hours";
import { createHookWrapper } from "./test-utils";

/**
 * Study hours' reads and writes (#8758), against the API's own response
 * shapes: what each write sends, and what is read again after it, whether it
 * worked or not.
 */

const CHAPTER = "chapter-1";
const VIEWER = "viewer";

const ok = <T,>(data: T, status = 200) => ({
  data,
  response: { ok: true, status },
});
const refused = (status: number) => ({
  error: { statusCode: status },
  response: { ok: false, status },
});

const mine = {
  week_start: "2027-01-17",
  week_minutes: 0,
  semester_minutes: 0,
  owed: null,
  can_start: true,
  running: null,
  sessions: [],
};
const answers: Record<string, unknown> = {
  "/v1/study-hours/mine": mine,
  "/v1/study-hours/week": { week_start: "2027-01-17", members: [] },
  "/v1/study-hours/semester": { id: null, label: null, members: [], past: [] },
  "/v1/study-hours/members/{userId}": { user_id: "u1", weeks: [] },
  "/v1/activity/standing": { unavailable: [] },
};

type Verb = ReturnType<typeof vi.fn>;
function clientWith(writes: Partial<Record<"PUT" | "POST" | "DELETE", Verb>>) {
  return {
    GET: vi.fn<(path: string, init?: unknown) => Promise<unknown>>(
      async (path) => {
        if (!(path in answers)) throw new Error(`unexpected ${path}`);
        return ok(answers[path]);
      },
    ),
    ...writes,
  };
}

const requirements = (over: Partial<StudyRequirementsBody> = {}) => ({
  user_ids: ["u1", "u2"],
  minutes: 180,
  kind: "weekly" as const,
  ...over,
});

describe("study hours' reads", () => {
  it("ask for the week, the semester and the member named", async () => {
    const client = clientWith({});
    const { result } = renderHook(
      () => ({
        week: useStudyHoursWeek("2027-01-10"),
        now: useStudyHoursSemester(null),
        past: useStudyHoursSemester("fall"),
        person: useMemberStudyHours("u1", null),
        personThen: useMemberStudyHours("u1", "fall"),
      }),
      { wrapper: createHookWrapper({ client, chapterId: CHAPTER }) },
    );
    await waitFor(() =>
      expect(Object.values(result.current).every((q) => q.isSuccess)).toBe(
        true,
      ),
    );
    const asked = client.GET.mock.calls.map(([path, init]) => [
      path,
      (init as { params: unknown }).params,
    ]);
    expect(asked).toEqual([
      ["/v1/study-hours/week", { query: { week: "2027-01-10" } }],
      // The semester running now has no id to send.
      ["/v1/study-hours/semester", { query: {} }],
      ["/v1/study-hours/semester", { query: { semester: "fall" } }],
      [
        "/v1/study-hours/members/{userId}",
        { path: { userId: "u1" }, query: {} },
      ],
      [
        "/v1/study-hours/members/{userId}",
        { path: { userId: "u1" }, query: { semester: "fall" } },
      ],
    ]);
  });

  it("keep the semester on screen until the one stepped to lands", async () => {
    let land = () => {};
    const GET = vi.fn((_path: string, init?: unknown) => {
      const { semester } = (
        init as { params: { query: { semester?: string } } }
      ).params.query;
      const body = { id: semester ?? null, label: null, members: [], past: [] };
      return semester
        ? new Promise((resolve) => (land = () => resolve(ok(body))))
        : Promise.resolve(ok(body));
    });
    const { result, rerender } = renderHook(
      ({ semester }: { semester: string | null }) =>
        useStudyHoursSemester(semester),
      {
        initialProps: { semester: null as string | null },
        wrapper: createHookWrapper({ client: { GET }, chapterId: CHAPTER }),
      },
    );
    await waitFor(() => expect(result.current.data?.id).toBeNull());
    rerender({ semester: "fall" });
    expect(result.current.data?.id).toBeNull();
    await act(async () => land());
    await waitFor(() => expect(result.current.data?.id).toBe("fall"));
  });

  it("read nothing with no chapter, or while the page holds them back", () => {
    const client = clientWith({});
    const reads = (enabled: boolean) => () => {
      useMyStudyHours({ enabled });
      useStudyHoursWeek("2027-01-17", { enabled });
      useStudyHoursSemester(null, { enabled });
      useMemberStudyHours("u1", null, { enabled });
    };
    renderHook(reads(true), { wrapper: createHookWrapper({ client }) });
    renderHook(reads(false), {
      wrapper: createHookWrapper({ client, chapterId: CHAPTER }),
    });
    expect(client.GET).not.toHaveBeenCalled();
  });
});

describe("study hours' writes", () => {
  it("send what the API takes", async () => {
    const client = clientWith({
      PUT: vi.fn(async () => ok({ changed: 2 })),
      POST: vi.fn(async () => ok({ id: "s1", total_foreground_minutes: 52 })),
      DELETE: vi.fn(async () => ({ response: { ok: true, status: 204 } })),
    });
    const { result } = renderHook(
      () => ({
        set: useSetStudyHours(),
        clear: useClearStudyHours(),
        start: useStartStudyTimer(),
        stop: useStopStudyTimer(),
        remove: useRemoveStudySession(),
      }),
      { wrapper: createHookWrapper({ client, chapterId: CHAPTER }) },
    );
    const body = requirements({ kind: "once", due_on: "2027-01-31" });
    await act(async () => {
      await result.current.set.mutateAsync(body);
      await result.current.clear.mutateAsync("u1");
      await result.current.start.mutateAsync();
      await result.current.stop.mutateAsync();
      await result.current.remove.mutateAsync("s1");
    });
    expect(client.PUT!.mock.calls).toEqual([
      ["/v1/study-hours/requirements", { body }],
    ]);
    expect(client.POST!.mock.calls).toEqual([
      ["/v1/study-sessions/start", { body: {} }],
      ["/v1/study-sessions/stop"],
    ]);
    expect(client.DELETE!.mock.calls).toEqual([
      [
        "/v1/study-hours/requirements/{userId}",
        { params: { path: { userId: "u1" } } },
      ],
      ["/v1/study-sessions/{id}", { params: { path: { id: "s1" } } }],
    ]);
  });

  // Named as hooks, which each of them is.
  const useWrites = {
    "Set hours": function useSet() {
      const set = useSetStudyHours();
      return () => set.mutateAsync(requirements());
    },
    "Take off the list": function useClear() {
      const clear = useClearStudyHours();
      return () => clear.mutateAsync("u1");
    },
    Start: function useStart() {
      const start = useStartStudyTimer();
      return () => start.mutateAsync();
    },
    Stop: function useStop() {
      const stop = useStopStudyTimer();
      return () => stop.mutateAsync();
    },
    "Take off a session": function useRemove() {
      const remove = useRemoveStudySession();
      return () => remove.mutateAsync("s1");
    },
  };
  it("reads every one of them again when the timer fills", async () => {
    const client = clientWith({});
    const { result } = renderHook(
      () => ({
        mine: useMyStudyHours(),
        standing: useActivityStanding(),
        refresh: useRefreshStudyHours(),
      }),
      { wrapper: createHookWrapper({ client, chapterId: CHAPTER }) },
    );
    await waitFor(() => expect(result.current.standing.isSuccess).toBe(true));
    await waitFor(() => expect(result.current.mine.isSuccess).toBe(true));
    client.GET.mockClear();
    act(() => result.current.refresh());
    await waitFor(() => expect(client.GET).toHaveBeenCalledTimes(2));
    expect(client.GET.mock.calls.map(([path]) => path).sort()).toEqual([
      "/v1/activity/standing",
      "/v1/study-hours/mine",
    ]);
  });

  // A write that failed may still have been behind (stopped on another
  // device, taken off already), so what stands is read either way.
  it.each(
    Object.keys(useWrites).flatMap((name) => [
      [name, "works", ok({ changed: 1 })] as const,
      [name, "fails", refused(500)] as const,
    ]),
  )(
    "%s reads every study figure on screen again when it %s, before it settles",
    async (name, outcome, answer) => {
      const verb = vi.fn(async () => answer);
      const client = clientWith({ PUT: verb, POST: verb, DELETE: verb });
      const { result } = renderHook(
        () => ({
          mine: useMyStudyHours(),
          week: useStudyHoursWeek("2027-01-17"),
          semester: useStudyHoursSemester(null),
          person: useMemberStudyHours("u1", null),
          standing: useActivityStanding(),
          write: useWrites[name as keyof typeof useWrites](),
        }),
        { wrapper: createHookWrapper({ client, chapterId: CHAPTER }) },
      );
      await waitFor(() => expect(client.GET).toHaveBeenCalledTimes(5));
      await waitFor(() => expect(result.current.standing.isSuccess).toBe(true));
      client.GET.mockClear();

      await act(async () => {
        const sent = result.current.write();
        if (outcome === "works") await sent;
        else await expect(sent).rejects.toMatchObject({ statusCode: 500 });
      });

      expect(client.GET.mock.calls.map(([path]) => path).sort()).toEqual(
        Object.keys(answers).sort(),
      );
    },
  );

  it("sends a chapter larger than one save takes in more than one", async () => {
    const PUT = vi.fn(
      async (_path: string, { body }: { body: StudyRequirementsBody }) =>
        ok({ changed: body.user_ids.length }),
    );
    const { result } = renderHook(() => useSetStudyHours(), {
      wrapper: createHookWrapper({
        client: clientWith({ PUT }),
        chapterId: CHAPTER,
      }),
    });
    const most = STUDY_REQUIREMENT_MEMBERS_MAX;
    const everyone = Array.from({ length: most * 2 + 1 }, (_, i) => `u${i}`);
    let answer: unknown;
    await act(async () => {
      answer = await result.current.mutateAsync(
        requirements({ user_ids: everyone }),
      );
    });
    const sent = PUT.mock.calls.map(([, init]) => init.body);
    expect(sent.map((body) => body.user_ids.length)).toEqual([most, most, 1]);
    expect(sent.flatMap((body) => body.user_ids)).toEqual(everyone);
    expect(sent.every((body) => body.minutes === 180)).toBe(true);
    expect(answer).toEqual({ changed: everyone.length });
  });

  it("stops at a save that fails, and says so", async () => {
    const PUT = vi
      .fn()
      .mockResolvedValueOnce(ok({ changed: 200 }))
      .mockResolvedValue(refused(500));
    const { result } = renderHook(() => useSetStudyHours(), {
      wrapper: createHookWrapper({
        client: clientWith({ PUT }),
        chapterId: CHAPTER,
      }),
    });
    await act(async () => {
      await expect(
        result.current.mutateAsync(
          requirements({
            user_ids: Array.from({ length: 450 }, (_, i) => `u${i}`),
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 500 });
    });
    expect(PUT).toHaveBeenCalledTimes(2);
  });
});

describe("useNextStudySessions", () => {
  /** Wednesday, January 20, 2027, noon. */
  const NOW = new Date(2027, 0, 20, 12);
  const at = (day: number, hour: number) =>
    new Date(2027, 0, day, hour).toISOString();
  type Event = components["schemas"]["EventResponseDto"];
  const event = (
    id: string,
    day: number,
    hour: number,
    over: Partial<Event> = {},
  ) =>
    ({
      id,
      name: `Study session ${id}`,
      location: "Main library",
      start_time: at(day, hour),
      end_time: at(day, hour + 2),
      timing: "timed",
      calendar_only: false,
      is_mandatory: false,
      event_type_id: "study",
      required_role_ids: null,
      optional_role_ids: null,
      excluded_role_ids: null,
      required_user_ids: [],
      optional_user_ids: [],
      excluded_user_ids: [],
      others_invited: null,
      ...over,
    }) as Event;
  const type = (
    id: string,
    counts: boolean,
    color_key: EventTypeColorKey = "sky",
  ) => ({ id, name: id, color_key, counts_study_hours: counts });

  async function next(
    events: Event[],
    types = [type("study", true), type("social", false)],
  ) {
    const reads: Record<string, unknown> = {
      "/v1/events": events,
      "/v1/event-types": types,
      "/v1/chapters": [{ chapter_id: CHAPTER, role_ids: ["member"] }],
      "/v1/users/me": { id: VIEWER },
    };
    const client = {
      GET: vi.fn(async (path: string) => {
        if (!(path in reads)) throw new Error(`unexpected ${path}`);
        return ok(reads[path]);
      }),
    };
    const { result } = renderHook(
      () => ({ next: useNextStudySessions(NOW), reading: useIsFetching() }),
      {
        wrapper: createHookWrapper({
          client,
          chapterId: CHAPTER,
          userId: VIEWER,
        }),
      },
    );
    // What draws them waits, rather than have them land over what's there.
    expect(result.current.next).toEqual({ sessions: [], coming: true });
    await waitFor(() => expect(client.GET).toHaveBeenCalledTimes(4));
    await waitFor(() => expect(result.current.reading).toBe(0));
    expect(result.current.next.coming).toBe(false);
    return result.current.next.sessions;
  }

  it("lists the next three that count, soonest first, one going on now included", async () => {
    const list = await next([
      event("later", 24, 19),
      event("fourth", 27, 19),
      event("tomorrow", 21, 19, { location: " " }),
      event("over", 19, 19),
      event("now", 20, 11),
      event("party", 21, 20, { event_type_id: "social" }),
      event("untyped", 21, 20, { event_type_id: null }),
    ]);
    expect(list.map((one) => one.id)).toEqual(["now", "tomorrow", "later"]);
    expect(list[1]).toEqual({
      id: "tomorrow",
      when: expect.stringMatching(/^Tomorrow · 7:00\sPM$/),
      // It has no place, so its name says which it is.
      place: "Study session tomorrow",
      day: { date: "21", month: "Jan" },
      color: "sky",
    });
  });

  it("leaves out one the member isn't invited to", async () => {
    const list = await next([
      event("theirs", 21, 19, { excluded_user_ids: [VIEWER] }),
      event("mine", 22, 19),
    ]);
    expect(list.map((one) => one.id)).toEqual(["mine"]);
  });

  it("is empty in a chapter whose event types count no study hours", async () => {
    expect(await next([event("a", 21, 19)], [type("study", false)])).toEqual(
      [],
    );
  });

  it("leaves out one only on the calendar, where nobody is marked", async () => {
    const list = await next([
      event("holiday", 21, 19, { calendar_only: true }),
      event("real", 22, 19),
    ]);
    expect(list.map((one) => one.id)).toEqual(["real"]);
  });
});

describe("useStudyCandidates", () => {
  const member = (
    id: string,
    name: string,
    role_ids: string[],
    over: Record<string, unknown> = {},
  ) => ({
    id: `m-${id}`,
    user_id: id,
    display_name: name,
    avatar_url: null,
    role_ids,
    is_alumni: false,
    pledge_class_id: "c1",
    fraternal_position: null,
    ...over,
  });
  const role = (
    id: string,
    name: string,
    system_key: string | null,
    included_in_study_hours = true,
  ) => ({
    id,
    name,
    system_key,
    is_system: system_key !== null,
    permissions: [],
    display_order: 1,
    included_in_study_hours,
  });

  async function candidates(reads: Record<string, unknown>) {
    const client = {
      GET: vi.fn(async (path: string) =>
        path in reads ? ok(reads[path]) : refused(500),
      ),
    };
    const owing = [
      {
        userId: "long",
        owed: {
          kind: "weekly" as const,
          minutes: 180,
          due_on: null,
          done_minutes: 0,
        },
      },
    ];
    const { result } = renderHook(() => useStudyCandidates(owing), {
      wrapper: createHookWrapper({ client, chapterId: CHAPTER }),
    });
    await waitFor(() => expect(result.current.read.data).toBeDefined());
    // The people, the roles, the classes, and the space they belong to.
    await waitFor(() => expect(client.GET).toHaveBeenCalledTimes(4));
    await act(async () => {});
    return result.current.people;
  }

  const members = [
    member("long", "Amy Long", ["r-active"], { fraternal_position: 2 }),
    member("hart", "Joe Hart", ["r-new"], { fraternal_position: 1 }),
    member("both", "Cal Reyes", ["r-new", "r-active"], {
      pledge_class_id: null,
    }),
    member("gone", "Ben Alder", ["r-alum"], { is_alumni: true }),
  ];

  it("lists who is here now by last name, with their number, group and hours owed", async () => {
    const people = await candidates({
      "/v1/members": members,
      "/v1/roles": [
        role("r-active", "Active", "MEMBER"),
        role("r-new", "New Member", "NEW_MEMBER"),
        role("r-alum", "Alumni", "ALUMNI", false),
      ],
      "/v1/pledge-classes": [{ id: "c1", name: "Alpha" }],
    });
    expect(
      people.map(({ name, place, newMember, owes }) => ({
        name,
        place,
        newMember,
        owes,
      })),
    ).toEqual([
      { name: "Joe Hart", place: 1, newMember: true, owes: null },
      {
        name: "Amy Long",
        place: 2,
        newMember: false,
        owes: "3 hours every week",
      },
      // Moving from new member to active holds both for a moment.
      { name: "Cal Reyes", place: null, newMember: false, owes: null },
    ]);
  });

  it("leaves out a role with Study hours off and a member with no base role", async () => {
    const people = await candidates({
      "/v1/members": [
        member("long", "Amy Long", ["r-active"]),
        member("coach", "Dan Moss", ["r-active", "r-coach"]),
        member("host", "Eli Nash", ["r-active", "r-host"]),
        member("none", "Gus Orr", ["r-host"]),
      ],
      "/v1/roles": [
        role("r-active", "Active", "MEMBER"),
        role("r-coach", "Coaches", null, false),
        { ...role("r-host", "Hosts", null), included_in_points: false },
      ],
      "/v1/pledge-classes": [],
    });
    expect(people.map((person) => person.name)).toEqual([
      "Amy Long",
      "Eli Nash",
    ]);
  });

  it("waits for the roles, so nobody it leaves out is offered first", async () => {
    let answerRoles = () => {};
    const rolesOut = new Promise<void>((resolve) => (answerRoles = resolve));
    const client = {
      GET: vi.fn(async (path: string) => {
        if (path === "/v1/roles") {
          await rolesOut;
          return ok([
            role("r-active", "Active", "MEMBER"),
            role("r-new", "New Member", "NEW_MEMBER"),
            role("r-alum", "Alumni", "ALUMNI", false),
          ]);
        }
        return ok(path === "/v1/members" ? members : []);
      }),
    };
    const { result } = renderHook(
      () => ({ list: useStudyCandidates([]), reading: useIsFetching() }),
      { wrapper: createHookWrapper({ client, chapterId: CHAPTER }) },
    );
    await waitFor(() => expect(result.current.reading).toBe(1));
    expect(result.current.list.read.data).toBeUndefined();
    await act(async () => answerRoles());
    await waitFor(() => expect(result.current.list.read.data).toBeDefined());
    expect(result.current.list.people).toHaveLength(3);
  });

  it("still lists everyone when the roles and classes don't load", async () => {
    const people = await candidates({ "/v1/members": members });
    expect(people.map((person) => person.name)).toEqual([
      "Ben Alder",
      "Joe Hart",
      "Amy Long",
      "Cal Reyes",
    ]);
    expect(people.some((person) => person.newMember)).toBe(false);
    expect(people.every((person) => person.place === null)).toBe(true);
  });
});
