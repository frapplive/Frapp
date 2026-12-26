import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StudyOwed } from "./study-hours";
import {
  useMyStudyPage,
  useStudyClock,
  useStudyHoursForm,
  useStudyHoursPage,
  useTakeOffStudy,
  useTakeOffStudyList,
  type StudyHoursFormFor,
} from "./study-hours-page";
import { createHookWrapper } from "./test-utils";

/**
 * What the study hours screens hold and do (#8758), once for web and the
 * phone. January 2027's Sundays are the 3rd, 10th, 17th, 24th and 31st; every
 * time is built from local parts, so no time zone moves a day.
 */

const CHAPTER = "chapter-1";
/** Wednesday, January 20, 2027, noon. */
const NOW = new Date(2027, 0, 20, 12);

const ok = <T,>(data: T, status = 200) => ({
  data,
  response: { ok: true, status },
});
const refused = (statusCode: number, message?: string) => ({
  error: { statusCode, message },
  response: { ok: false, status: statusCode },
});

/** A write the spec answers when it chooses, as a slow network does. */
function held() {
  const waiting: ((answer: unknown) => void)[] = [];
  return {
    call: vi.fn<(...args: unknown[]) => Promise<unknown>>(
      () =>
        new Promise((resolve) => {
          waiting.push(resolve);
        }),
    ),
    answer: (answer: unknown) => act(async () => waiting.shift()!(answer)),
  };
}

const weekly = (minutes: number, done = 0): StudyOwed => ({
  kind: "weekly",
  minutes,
  due_on: null,
  done_minutes: done,
});

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("useStudyClock", () => {
  const started = (minutesAgo: number) =>
    new Date(NOW.getTime() - minutesAgo * 60_000).toISOString();
  const pass = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
  });

  it("ticks by the second from the server's start", () => {
    const { result } = renderHook(() => useStudyClock(started(42), vi.fn()));
    expect(result.current.clock).toBe("0:42:00");
    expect(result.current.since).toMatch(/^Since 11:18\sAM$/);
    pass(1_000);
    expect(result.current.clock).toBe("0:42:01");
    pass(18 * 60_000);
    expect(result.current.clock).toBe("1:00:01");
  });

  it("says it is full when it reaches three hours, and asks again while it still shows", () => {
    const onFull = vi.fn();
    const { result, rerender } = renderHook(() =>
      // A new function each render, as a screen passes one.
      useStudyClock(started(179), () => onFull()),
    );
    pass(59_000);
    expect(onFull).not.toHaveBeenCalled();
    pass(1_000);
    expect(onFull).toHaveBeenCalledTimes(1);
    // Drawing again is no reason to ask again.
    rerender();
    pass(14_000);
    expect(onFull).toHaveBeenCalledTimes(1);
    // A device whose clock runs ahead asked before the server had stopped it.
    pass(1_000);
    expect(onFull).toHaveBeenCalledTimes(2);
    expect(result.current.clock).toBe("3:00:00");
  });

  it("says so at once for one that filled while the app was closed", () => {
    const onFull = vi.fn();
    renderHook(() => useStudyClock(started(600), onFull));
    expect(onFull).toHaveBeenCalledTimes(1);
  });

  it("stops ticking when it leaves the screen", () => {
    const { unmount } = renderHook(() => useStudyClock(started(5), vi.fn()));
    pass(2_000);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("useMyStudyPage", () => {
  const session = {
    kind: "alone",
    id: "s1",
    event_id: null,
    name: null,
    location: null,
    starts_at: new Date(2027, 0, 19, 16, 10).toISOString(),
    ends_at: new Date(2027, 0, 19, 17, 2).toISOString(),
    minutes: 52,
    marked_by_name: null,
    removable: true,
  };

  /** A server whose timer starts and stops as the writes say. */
  function open(post: (path: string) => unknown) {
    const state = { running: null as { id: string } | null };
    const client = {
      GET: vi.fn(async (path: string) =>
        path === "/v1/study-hours/mine"
          ? ok({
              week_start: "2027-01-17",
              week_minutes: 52,
              semester_minutes: 52,
              owed: null,
              can_start: true,
              running: state.running && {
                ...state.running,
                started_at: NOW.toISOString(),
              },
              sessions: [session],
            })
          : ok([]),
      ),
      POST: vi.fn(async (path: string) => post(path)),
    };
    const tell = vi.fn();
    const hook = renderHook(() => useMyStudyPage({ tell }), {
      wrapper: createHookWrapper({ client, chapterId: CHAPTER }),
    });
    return { ...hook, client, tell, state };
  }

  it("starts the timer, and holds the button until the clock can be drawn", async () => {
    const post = held();
    const page = open(() => post.call());
    await waitFor(() => expect(page.result.current.rows).toHaveLength(1));
    expect(page.result.current.running).toBeNull();

    act(() => page.result.current.start());
    await waitFor(() => expect(page.result.current.busy).toBe(true));
    page.state.running = { id: "t1" };
    await post.answer(ok({ id: "t1" }, 201));
    await waitFor(() => expect(page.result.current.busy).toBe(false));
    // Never free to press again with the clock still missing.
    expect(page.result.current.running?.id).toBe("t1");
    expect(page.tell).not.toHaveBeenCalled();
  });

  it.each([
    [52, "52 minutes added"],
    [180, "3 hours added"],
    [0, "Under a minute, so nothing was added"],
  ])("says what %i minutes came to when it stops", async (minutes, line) => {
    const page = open(() =>
      ok({ id: "t1", total_foreground_minutes: minutes }),
    );
    await waitFor(() => expect(page.result.current.rows).toHaveLength(1));
    act(() => page.result.current.stop());
    await waitFor(() => expect(page.tell).toHaveBeenCalledWith(line));
  });

  it("says a start or a stop that failed, and offers it again", async () => {
    const page = open(() => refused(500));
    await waitFor(() => expect(page.result.current.rows).toHaveLength(1));
    act(() => page.result.current.start());
    await waitFor(() =>
      expect(page.tell).toHaveBeenCalledWith(
        expect.stringMatching(/^The timer didn't start\./),
        "failed",
        expect.any(Function),
      ),
    );
    act(() => page.result.current.stop());
    await waitFor(() =>
      expect(page.tell).toHaveBeenLastCalledWith(
        expect.stringMatching(/^The timer didn't stop\./),
        "failed",
        expect.any(Function),
      ),
    );
    const again = page.tell.mock.lastCall![2] as () => void;
    page.client.POST.mockClear();
    act(() => again());
    await waitFor(() =>
      expect(page.client.POST).toHaveBeenCalledWith("/v1/study-sessions/stop"),
    );
  });

  it("offers no second try where trying again can't work", async () => {
    // Stopped on another device a moment ago.
    const page = open(() => refused(404, "Your timer is not running."));
    await waitFor(() => expect(page.result.current.rows).toHaveLength(1));
    act(() => page.result.current.stop());
    await waitFor(() => expect(page.tell).toHaveBeenCalled());
    const [, outcome, again] = page.tell.mock.lastCall!;
    expect(outcome).toBe("failed");
    expect(again).toBeUndefined();
  });
});

describe.each([
  {
    what: "useTakeOffStudy",
    use: useTakeOffStudy,
    row: { id: "s1", length: "52 minutes" },
    sent: ["/v1/study-sessions/{id}", { params: { path: { id: "s1" } } }],
    done: "Hours taken off",
    failed: /^Those hours weren't taken off\./,
  },
  {
    what: "useTakeOffStudyList",
    use: useTakeOffStudyList,
    row: { userId: "u1", name: "Amy Long" },
    sent: [
      "/v1/study-hours/requirements/{userId}",
      { params: { path: { userId: "u1" } } },
    ],
    done: "Amy Long owes no hours",
    failed: /^Amy Long is still on the list\./,
  },
])("$what", ({ use, row, sent, done, failed }) => {
  type Off = ReturnType<typeof useTakeOffStudy>;
  function open() {
    const remove = held();
    const tell = vi.fn();
    const { result } = renderHook(
      () =>
        use({ tell }) as unknown as Omit<Off, "ask"> & {
          ask: (asked: typeof row) => void;
        },
      {
        wrapper: createHookWrapper({
          client: { DELETE: remove.call },
          chapterId: CHAPTER,
        }),
      },
    );
    return { result, remove, tell };
  }

  it("sends nothing until it is confirmed", () => {
    const { result, remove } = open();
    act(() => result.current.ask(row));
    expect(result.current.asked).toEqual(row);
    act(() => result.current.close());
    expect(result.current.asked).toBeNull();
    act(() => result.current.confirm());
    expect(remove.call).not.toHaveBeenCalled();
  });

  it("stays open while it is on its way, then closes and says it's done", async () => {
    const { result, remove, tell } = open();
    act(() => result.current.ask(row));
    act(() => result.current.confirm());
    await waitFor(() => expect(result.current.pending).toBe(true));
    // A second press while it is on its way.
    act(() => result.current.confirm());
    expect(remove.call.mock.calls).toEqual([sent]);
    // Escape, or a press outside, while it waits.
    act(() => result.current.close());
    expect(result.current.asked).toEqual(row);

    await remove.answer({ response: { ok: true, status: 204 } });
    await waitFor(() => expect(result.current.asked).toBeNull());
    expect(result.current.pending).toBe(false);
    expect(tell.mock.calls).toEqual([[done]]);
  });

  it("says a failure, and never that it's done", async () => {
    const { result, remove, tell } = open();
    act(() => result.current.ask(row));
    act(() => result.current.confirm());
    await waitFor(() => expect(remove.call).toHaveBeenCalled());
    await remove.answer(refused(500));
    await waitFor(() => expect(tell).toHaveBeenCalledTimes(1));
    expect(tell).toHaveBeenCalledWith(expect.stringMatching(failed), "failed");
    await waitFor(() => expect(result.current.asked).toBeNull());
  });
});

describe("useStudyHoursPage", () => {
  function open(opensOn?: string) {
    const client = {
      GET: vi.fn(
        async (
          path: string,
          { params }: { params: { query: Record<string, string> } },
        ) => {
          if (path === "/v1/study-hours/week") {
            return ok({ week_start: params.query.week, members: [] });
          }
          if (path !== "/v1/study-hours/semester") {
            throw new Error(`unexpected ${path}`);
          }
          const id = params.query.semester ?? null;
          return ok({
            id,
            label: id && "Fall 2026",
            hosted_sessions: 0,
            people: 0,
            minutes: 0,
            members: [],
            past: [{ id: "fall", label: "Fall 2026" }],
          });
        },
      ),
    };
    const hook = renderHook(() => useStudyHoursPage(opensOn), {
      wrapper: createHookWrapper({ client, chapterId: CHAPTER }),
    });
    const asked = () =>
      client.GET.mock.calls.map(([path, init]) =>
        path.endsWith("/week")
          ? init.params.query.week
          : (init.params.query.semester ?? "now"),
      );
    return { ...hook, client, asked };
  }

  it("steps back a week and forward to this one, and never past it", async () => {
    const { result, asked } = open();
    await waitFor(() => expect(result.current.week.rows).not.toBeNull());
    expect(result.current.week).toMatchObject({
      label: "This week",
      current: true,
      next: null,
    });

    act(() => result.current.week.previous());
    act(() => result.current.week.previous());
    expect(result.current.week).toMatchObject({
      label: "January 3 to 9",
      // A record: nobody's hours are changed from it.
      current: false,
    });
    act(() => result.current.week.next!());
    act(() => result.current.week.next!());
    expect(result.current.week).toMatchObject({
      label: "This week",
      current: true,
      next: null,
    });
    await waitFor(() =>
      expect(new Set(asked())).toEqual(
        new Set(["2027-01-17", "2027-01-10", "2027-01-03"]),
      ),
    );
  });

  it("opens on everyone in a past semester an address names", async () => {
    const { result, asked } = open("fall");
    expect(result.current.view).toBe("everyone");
    await waitFor(() =>
      expect(result.current.semester.totals?.label).toBe("Fall 2026"),
    );
    expect(asked()).toEqual(["fall"]);
    // Someone opened from this list opens in its semester, and from this
    // week's in the one running now.
    expect(result.current.past).toBe("fall");
    act(() => result.current.setView("owe"));
    expect(result.current.past).toBeNull();
  });

  it("moves on to the new week when it begins, unless another is open", async () => {
    // Saturday, just before midnight.
    vi.setSystemTime(new Date(2027, 0, 23, 23, 59, 40));
    const { result, asked } = open();
    await waitFor(() => expect(result.current.week.rows).not.toBeNull());
    expect(asked()).toEqual(["2027-01-17"]);

    await act(async () => vi.advanceTimersByTime(31_000));
    expect(result.current.week).toMatchObject({
      label: "This week",
      current: true,
      next: null,
    });
    await waitFor(() => expect(asked()).toEqual(["2027-01-17", "2027-01-24"]));

    // Stepped back to a week: midnight doesn't turn the page.
    act(() => result.current.week.previous());
    expect(result.current.week.label).toBe("January 17 to 23");
    await act(async () => vi.advanceTimersByTime(7 * 86_400_000));
    expect(result.current.week.label).toBe("January 17 to 23");
  });

  it("reads each view only while it is open, and keeps where each was stepped to", async () => {
    const { result, asked } = open();
    await waitFor(() => expect(result.current.week.rows).not.toBeNull());
    act(() => result.current.week.previous());
    act(() => result.current.setView("everyone"));
    await waitFor(() =>
      expect(result.current.semester.totals?.label).toBe("This semester"),
    );
    act(() =>
      result.current.semester.step(result.current.semester.totals!.previous!),
    );
    await waitFor(() =>
      expect(result.current.semester.totals?.label).toBe("Fall 2026"),
    );
    act(() => result.current.setView("owe"));
    expect(result.current.week.label).toBe("January 10 to 16");
    act(() => result.current.setView("everyone"));
    expect(result.current.semester.totals?.label).toBe("Fall 2026");
    // Forward from the newest past semester is the one running now.
    act(() =>
      result.current.semester.step(result.current.semester.totals!.next!),
    );
    expect(result.current.semester.totals?.label).toBe("This semester");
    expect(asked().slice(0, 4)).toEqual([
      "2027-01-17",
      "2027-01-10",
      "now",
      "fall",
    ]);
  });
});

describe("useStudyHoursForm", () => {
  const member = (id: string, name: string, role: string) => ({
    id: `m-${id}`,
    user_id: id,
    display_name: name,
    avatar_url: null,
    role_ids: [role],
    is_alumni: false,
    pledge_class_id: null,
  });
  const role = (id: string, system_key: string) => ({
    id,
    name: id,
    system_key,
    is_system: true,
    permissions: [],
    display_order: 1,
  });

  function open(about: StudyHoursFormFor = "new") {
    const put = held();
    const tell = vi.fn();
    const onSaved = vi.fn();
    const reads: Record<string, unknown> = {
      "/v1/study-hours/week": {
        week_start: "2027-01-17",
        members: [
          {
            user_id: "amy",
            display_name: "Amy Long",
            avatar_url: null,
            owed: weekly(180),
            sessions: [],
          },
        ],
      },
      "/v1/members": [
        member("amy", "Amy Long", "active"),
        member("joe", "Joe Hart", "new"),
        member("dov", "Dov Kim", "new"),
      ],
      "/v1/roles": [role("active", "MEMBER"), role("new", "NEW_MEMBER")],
      "/v1/pledge-classes": [],
    };
    const client = {
      GET: vi.fn(async (path: string) => ok(reads[path])),
      PUT: put.call,
    };
    const { result } = renderHook(
      () => useStudyHoursForm({ about, tell, onSaved }),
      { wrapper: createHookWrapper({ client, chapterId: CHAPTER }) },
    );
    return { result, client, reads, put, tell, onSaved };
  }
  const listed = async (form: ReturnType<typeof open>) => {
    await waitFor(() => expect(form.result.current.groups[0]?.key).toBe("new"));
    await waitFor(() =>
      expect(form.result.current.people.some((one) => one.owes)).toBe(true),
    );
    return form.result;
  };

  it("can't be saved while something is needed", async () => {
    const form = open();
    const result = await listed(form);
    expect(result.current.unmet).toBe("People needed");
    act(() => result.current.save());
    act(() => result.current.toggle("amy"));
    act(() => result.current.set({ hours: "" }));
    expect(result.current.unmet).toBe("Hours needed");
    act(() => result.current.save());
    act(() => result.current.set({ hours: "3", kind: "once" }));
    expect(result.current.unmet).toBe("Day needed");
    act(() => result.current.save());
    expect(form.put.call).not.toHaveBeenCalled();
  });

  it("saves who is picked once, says how many, and closes", async () => {
    const form = open();
    const result = await listed(form);
    act(() => result.current.toggleGroup("new"));
    act(() => result.current.toggle("amy"));
    act(() => result.current.toggle("dov"));
    act(() => result.current.set({ hours: "1.5" }));
    expect(result.current.unmet).toBeNull();
    act(() => result.current.save());
    await waitFor(() => expect(result.current.saving).toBe(true));
    // A second press while it is on its way.
    act(() => result.current.save());
    expect(form.put.call.mock.calls).toEqual([
      [
        "/v1/study-hours/requirements",
        { body: { user_ids: ["joe", "amy"], minutes: 90, kind: "weekly" } },
      ],
    ]);
    expect(form.onSaved).not.toHaveBeenCalled();
    await form.put.answer(ok({ changed: 2 }));
    await waitFor(() => expect(form.onSaved).toHaveBeenCalledTimes(1));
    expect(form.tell.mock.calls).toEqual([["Hours set for 2 people"]]);
  });

  it("stays open with what was typed when the save fails", async () => {
    const form = open({ userId: "amy", name: "Amy Long", owed: null });
    const { result } = form;
    act(() => result.current.set({ hours: "4" }));
    act(() => result.current.save());
    await waitFor(() => expect(form.put.call).toHaveBeenCalled());
    await form.put.answer(refused(500));
    await waitFor(() =>
      expect(form.tell).toHaveBeenCalledWith(
        expect.stringMatching(/^Those hours weren't saved\./),
        "failed",
      ),
    );
    expect(form.onSaved).not.toHaveBeenCalled();
    expect(result.current.draft.hours).toBe("4");
    await waitFor(() => expect(result.current.saving).toBe(false));
  });

  it("opens on one person with what they owe, and reads no list of people", async () => {
    const { result, client } = open({
      userId: "amy",
      name: "Amy Long",
      owed: weekly(180, 60),
    });
    expect(result.current.picking).toBe(false);
    expect(result.current.draft.hours).toBe("3");
    expect(result.current.changed).toBe(false);
    act(() => result.current.set({ hours: "4" }));
    expect(result.current.changed).toBe(true);
    act(() => result.current.set({ hours: "3" }));
    expect(result.current.changed).toBe(false);
    await act(async () => {});
    // The space's own read says whether it is a chapter; nothing else goes out.
    expect(client.GET.mock.calls.map(([path]) => path)).toEqual([
      "/v1/chapters/current",
    ]);
  });

  it("never sends a day that is already past, which the server refuses", async () => {
    // Due Monday, still on this week's list on Wednesday, not done.
    const { result, put } = open({
      userId: "amy",
      name: "Amy Long",
      owed: {
        kind: "once",
        minutes: 360,
        due_on: "2027-01-18",
        done_minutes: 60,
      },
    });
    act(() => result.current.set({ hours: "7" }));
    expect(result.current.unmet).toBe("Day needed");
    act(() => result.current.save());
    await act(async () => {});
    expect(put.call).not.toHaveBeenCalled();
    act(() => result.current.set({ dueOn: "2027-01-22" }));
    expect(result.current.unmet).toBeNull();
  });

  it("lets go of someone picked who has left the chapter, so the rest can be saved", async () => {
    const form = open();
    const result = await listed(form);
    act(() => result.current.toggleGroup("everyone"));
    expect(result.current.draft.userIds.size).toBe(3);
    form.reads["/v1/members"] = [
      member("amy", "Amy Long", "active"),
      member("joe", "Joe Hart", "new"),
    ];
    await act(async () => void (await result.current.read.refetch()));
    await waitFor(() => expect(result.current.people).toHaveLength(2));
    act(() => result.current.save());
    await waitFor(() => expect(form.put.call).toHaveBeenCalled());
    const [, sent] = form.put.call.mock.calls[0] as [
      string,
      { body: { user_ids: string[] } },
    ];
    expect([...sent.body.user_ids].sort()).toEqual(["amy", "joe"]);
  });

  it("says what each person owes already, and keeps picks through a search", async () => {
    const result = await listed(open());
    expect(
      result.current.people.map((person) => [person.name, person.owes]),
    ).toEqual([
      ["Joe Hart", null],
      ["Dov Kim", null],
      ["Amy Long", "3 hours every week"],
    ]);
    act(() => result.current.toggle("amy"));
    act(() => result.current.setFind("jo"));
    expect(result.current.found.map((person) => person.name)).toEqual([
      "Joe Hart",
    ]);
    // Everyone is the chapter, not what the search shows.
    act(() => result.current.toggleGroup("everyone"));
    expect(result.current.draft.userIds.size).toBe(3);
    act(() => result.current.toggle("amy"));
    expect(result.current.groups.map((group) => group.on)).toEqual([
      true,
      false,
    ]);
  });
});
