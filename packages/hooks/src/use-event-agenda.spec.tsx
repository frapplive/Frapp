/** @vitest-environment jsdom */
import { QueryClient } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EVENT_LISTS_SAVE_DELAY_MS,
  useEventListsEditor,
  type EventLists,
} from "./use-event-agenda";
import { toggleAgendaTabled } from "@repo/validation";
import { createHookWrapper } from "./test-utils";

/**
 * One meeting's agenda and attachments editor (#4934): changes show at once,
 * coalesce into one save after a pause, never overlap, and a refused save
 * goes back to the server's lists.
 */

const CHAPTER = "ch-1";
const SERVER: EventLists = {
  agenda: [
    { id: "a", text: "A", done: false },
    { id: "b", text: "B", done: false },
  ],
  attachments: [],
};

function setup(PATCH: ReturnType<typeof vi.fn>, onFailed = vi.fn()) {
  const queryClient = new QueryClient();
  queryClient.setQueryData(["events", CHAPTER, "evt-1"], {
    id: "evt-1",
    ...SERVER,
  });
  const Wrapper = createHookWrapper({
    client: { PATCH },
    queryClient,
    chapterId: CHAPTER,
  });
  const view = renderHook(
    () => useEventListsEditor("evt-1", SERVER, { onFailed }),
    { wrapper: Wrapper },
  );
  return { ...view, queryClient, onFailed };
}

const check = (id: string) => (items: EventLists["agenda"]) =>
  items.map((item) => (item.id === id ? { ...item, done: true } : item));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useEventListsEditor (#4934)", () => {
  it("shows a change at once and sends a run of them as one save", async () => {
    const PATCH = vi.fn().mockResolvedValue({ data: {}, error: undefined });
    const { result } = setup(PATCH);
    act(() => {
      result.current.change("agenda", check("a"));
      result.current.change("agenda", check("b"));
    });
    expect(result.current.agenda.every((item) => item.done)).toBe(true);
    expect(PATCH).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EVENT_LISTS_SAVE_DELAY_MS);
    });
    expect(PATCH).toHaveBeenCalledTimes(1);
    expect(PATCH).toHaveBeenCalledWith("/v1/events/{id}", {
      params: { path: { id: "evt-1" } },
      body: {
        agenda: [
          { id: "a", text: "A", done: true },
          { id: "b", text: "B", done: true },
        ],
        // This build sends the outline, so the server takes it (#6478).
        agenda_outline: true,
      },
    });
  });

  it("never overlaps saves, and the next carries every change since", async () => {
    let answer!: (value: unknown) => void;
    const PATCH = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      )
      .mockResolvedValue({ data: {}, error: undefined });
    const { result } = setup(PATCH);
    act(() => result.current.change("agenda", check("a")));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EVENT_LISTS_SAVE_DELAY_MS);
    });
    // B is checked while A's save is still out.
    act(() => result.current.change("agenda", check("b")));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EVENT_LISTS_SAVE_DELAY_MS);
    });
    expect(PATCH).toHaveBeenCalledTimes(1);
    await act(async () => {
      answer({ data: {}, error: undefined });
      await vi.runAllTimersAsync();
    });
    expect(PATCH).toHaveBeenCalledTimes(2);
    expect(PATCH.mock.calls[1]?.[1].body.agenda).toEqual([
      { id: "a", text: "A", done: true },
      { id: "b", text: "B", done: true },
    ]);
  });

  it("goes back to the server's lists when a save is refused, and says so", async () => {
    const PATCH = vi
      .fn()
      .mockResolvedValue({ data: undefined, error: { message: "nope" } });
    const { result, onFailed } = setup(PATCH);
    act(() => result.current.change("agenda", check("a")));
    expect(result.current.agenda[0]?.done).toBe(true);
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(onFailed).toHaveBeenCalledTimes(1);
    // What went back, so the line says which list it was (#7974).
    expect(onFailed.mock.calls[0]![1]).toEqual(new Set(["agenda"]));
    expect(result.current.agenda).toEqual(SERVER.agenda);
    // Nothing retries it.
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(PATCH).toHaveBeenCalledTimes(1);
  });

  it("writes the save into the event's read and refetches only it and the list", async () => {
    const PATCH = vi.fn().mockResolvedValue({ data: {}, error: undefined });
    const { result, queryClient } = setup(PATCH);
    queryClient.setQueryData(["events", CHAPTER, "other"], { id: "other" });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    act(() => result.current.change("agenda", check("a")));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EVENT_LISTS_SAVE_DELAY_MS + 50);
    });
    expect(
      (queryClient.getQueryData(["events", CHAPTER, "evt-1"]) as EventLists)
        .agenda[0]?.done,
    ).toBe(true);
    // The request's flag stays out of the cached event.
    expect(
      queryClient.getQueryData(["events", CHAPTER, "evt-1"]),
    ).not.toHaveProperty("agenda_outline");
    expect(invalidate.mock.calls.map(([filters]) => filters)).toEqual([
      { queryKey: ["events", CHAPTER, "evt-1"], exact: true },
      { queryKey: ["events", CHAPTER], exact: true },
    ]);
  });

  it("sends a change still waiting when the editor goes away", async () => {
    const PATCH = vi.fn().mockResolvedValue({ data: {}, error: undefined });
    const { result, unmount } = setup(PATCH);
    act(() => result.current.change("agenda", check("a")));
    unmount();
    await act(async () => {
      await Promise.resolve();
    });
    expect(PATCH).toHaveBeenCalledTimes(1);
  });

  it("settles only once a save in flight, and what was queued behind it, has landed (#5534)", async () => {
    let finish: (value: unknown) => void = () => {};
    const PATCH = vi
      .fn()
      .mockImplementationOnce(
        () => new Promise((resolve) => (finish = resolve)),
      )
      .mockResolvedValue({ data: {}, error: undefined });
    const { result } = setup(PATCH);
    act(() => result.current.change("agenda", check("a")));
    await act(async () => {
      vi.advanceTimersByTime(EVENT_LISTS_SAVE_DELAY_MS);
    });
    expect(PATCH).toHaveBeenCalledTimes(1);
    // A change made while that save is out, then a settle.
    act(() => result.current.change("agenda", check("b")));
    let settled = false;
    let settling: Promise<void> = Promise.resolve();
    act(() => {
      settling = result.current.settle().then(() => {
        settled = true;
      });
    });
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(settled).toBe(false);
    await act(async () => {
      finish({ data: {}, error: undefined });
      await vi.runAllTimersAsync();
      await settling;
    });
    expect(settled).toBe(true);
    expect(PATCH).toHaveBeenCalledTimes(2);
  });
});

/**
 * Two officers saving the same agenda at once (#6483): each save names the
 * revision it was edited from, and one refused as stale re-reads the event,
 * replays its own changes on what is there now, and saves again.
 */
describe("useEventListsEditor, a stale save (#6483)", () => {
  const STALE = {
    data: undefined,
    error: { statusCode: 409, code: "event.agenda_stale", message: "stale" },
  };
  // What the other officer saved meanwhile: B checked, and a New business
  // item added.
  const THEIRS = {
    id: "evt-1",
    agenda: [
      { id: "a", text: "A", done: false },
      { id: "b", text: "B", done: true },
      { id: "n", text: "Formal", done: false, section: "new_business" },
    ],
    attachments: [],
    agenda_revision: 8,
  };

  function setupAt(
    PATCH: ReturnType<typeof vi.fn>,
    GET: ReturnType<typeof vi.fn>,
    onFailed = vi.fn(),
  ) {
    // Kept past the run-out timers, so a test can read what was cached.
    const queryClient = new QueryClient({
      defaultOptions: { queries: { gcTime: Infinity } },
    });
    queryClient.setQueryData(["events", CHAPTER, "evt-1"], {
      id: "evt-1",
      ...SERVER,
      agenda_revision: 7,
    });
    const Wrapper = createHookWrapper({
      client: { PATCH, GET },
      queryClient,
      chapterId: CHAPTER,
    });
    const view = renderHook(
      () =>
        useEventListsEditor(
          "evt-1",
          { ...SERVER, agendaRevision: 7 },
          { onFailed },
        ),
      { wrapper: Wrapper },
    );
    return { ...view, queryClient, onFailed };
  }

  it("sends the revision it was edited from", async () => {
    const PATCH = vi
      .fn()
      .mockResolvedValue({ data: { agenda_revision: 8 }, error: undefined });
    const { result } = setupAt(PATCH, vi.fn());
    act(() => result.current.change("agenda", check("a")));
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(PATCH.mock.calls[0]?.[1].body).toMatchObject({
      agenda_revision: 7,
    });
  });

  it("keeps the other officer's changes and saves its own on top", async () => {
    const PATCH = vi
      .fn()
      .mockResolvedValueOnce(STALE)
      .mockResolvedValue({ data: { agenda_revision: 9 }, error: undefined });
    const GET = vi.fn().mockResolvedValue({ data: THEIRS, error: undefined });
    const { result, onFailed, queryClient } = setupAt(PATCH, GET);
    act(() => result.current.change("agenda", check("a")));
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(GET).toHaveBeenCalledTimes(1);
    expect(PATCH).toHaveBeenCalledTimes(2);
    expect(PATCH.mock.calls[1]?.[1].body).toEqual({
      agenda: [
        { id: "a", text: "A", done: true },
        { id: "b", text: "B", done: true },
        { id: "n", text: "Formal", done: false, section: "new_business" },
      ],
      agenda_outline: true,
      agenda_revision: 8,
    });
    expect(onFailed).not.toHaveBeenCalled();
    expect(
      queryClient.getQueryData<{ agenda_revision: number }>([
        "events",
        CHAPTER,
        "evt-1",
      ])?.agenda_revision,
    ).toBe(9);
  });

  it("re-applies a mark as set, never undoing the same mark made there", async () => {
    const PATCH = vi
      .fn()
      .mockResolvedValueOnce(STALE)
      .mockResolvedValue({ data: { agenda_revision: 9 }, error: undefined });
    const GET = vi.fn().mockResolvedValue({ data: THEIRS, error: undefined });
    const { result } = setupAt(PATCH, GET);
    // This officer checks B too, as the row showed it unchecked.
    act(() =>
      result.current.change("agenda", (items) =>
        items.map((item) => (item.id === "b" ? { ...item, done: true } : item)),
      ),
    );
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(
      PATCH.mock.calls[1]?.[1].body.agenda.find(
        (item: { id: string }) => item.id === "b",
      ),
    ).toMatchObject({ done: true });
  });

  it("replays only what isn't saved yet, so an item added earlier isn't added twice", async () => {
    let answer!: (value: unknown) => void;
    const PATCH = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      )
      .mockResolvedValueOnce(STALE)
      .mockResolvedValue({ data: { agenda_revision: 10 }, error: undefined });
    // The agenda now holds this officer's saved X and the other's B check.
    const GET = vi.fn().mockResolvedValue({
      data: {
        ...THEIRS,
        agenda: [...THEIRS.agenda, { id: "x", text: "X", done: false }],
        agenda_revision: 9,
      },
      error: undefined,
    });
    const { result } = setupAt(PATCH, GET);
    act(() =>
      result.current.change("agenda", (items) => [
        ...items,
        { id: "x", text: "X", done: false },
      ]),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EVENT_LISTS_SAVE_DELAY_MS);
    });
    // A is checked while X's save is out.
    act(() => result.current.change("agenda", check("a")));
    await act(async () => {
      answer({ data: { agenda_revision: 8 }, error: undefined });
      await vi.runAllTimersAsync();
    });
    // X's save, A's stale one at 8, and A's again at 9.
    expect(PATCH).toHaveBeenCalledTimes(3);
    expect(PATCH.mock.calls[1]?.[1].body.agenda_revision).toBe(8);
    const last = PATCH.mock.calls[2]?.[1].body;
    expect(last.agenda_revision).toBe(9);
    expect(
      last.agenda.filter((item: { id: string }) => item.id === "x"),
    ).toHaveLength(1);
    expect(
      last.agenda.find((item: { id: string }) => item.id === "a"),
    ).toMatchObject({
      done: true,
    });
  });

  it("re-applies a Tabled mark on the other officer's agenda", async () => {
    const PATCH = vi
      .fn()
      .mockResolvedValueOnce(STALE)
      .mockResolvedValue({ data: { agenda_revision: 9 }, error: undefined });
    const GET = vi.fn().mockResolvedValue({ data: THEIRS, error: undefined });
    const { result } = setupAt(PATCH, GET);
    act(() =>
      result.current.change("agenda", (items) =>
        toggleAgendaTabled(items, "a", true),
      ),
    );
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    const saved = PATCH.mock.calls[1]?.[1].body.agenda;
    expect(saved.find((item: { id: string }) => item.id === "a")).toMatchObject(
      {
        tabled: true,
      },
    );
    // The other officer's New business item and check-off stay.
    expect(saved.find((item: { id: string }) => item.id === "n")).toBeDefined();
    expect(saved.find((item: { id: string }) => item.id === "b")).toMatchObject(
      {
        done: true,
      },
    );
  });

  it("gives up as for any refusal once the retries are spent", async () => {
    const PATCH = vi.fn().mockResolvedValue(STALE);
    const GET = vi.fn().mockResolvedValue({ data: THEIRS, error: undefined });
    const { result, onFailed } = setupAt(PATCH, GET);
    act(() => result.current.change("agenda", check("a")));
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    // The first save and two retries.
    expect(PATCH).toHaveBeenCalledTimes(3);
    expect(onFailed).toHaveBeenCalledTimes(1);
    expect(result.current.agenda).toEqual(SERVER.agenda);
  });

  it("gives up at once when the event can't be read again", async () => {
    const PATCH = vi.fn().mockResolvedValue(STALE);
    const GET = vi
      .fn()
      .mockResolvedValue({ data: undefined, error: { message: "gone" } });
    const { result, onFailed } = setupAt(PATCH, GET);
    act(() => result.current.change("agenda", check("a")));
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(PATCH).toHaveBeenCalledTimes(1);
    expect(onFailed).toHaveBeenCalledTimes(1);
  });
});

describe("useEventListsEditor keeps what this build can't read (#5186)", () => {
  // The event as a later release stored it: an attachment of a kind this
  // build doesn't know, between two it does, and an agenda field it doesn't
  // read. The readers skip both, so the lists the screen holds lack them.
  const STORED = {
    id: "evt-1",
    agenda: [
      { id: "a", text: "A", done: false, owner_id: "u-1" },
      { id: "b", text: "B", done: false },
    ],
    attachments: [
      { id: "l1", kind: "link", url: "https://a.example", title: "A" },
      { id: "t1", kind: "task", task_id: "task-9", title: "Task" },
      { id: "l2", kind: "link", url: "https://b.example", title: "B" },
    ],
  };
  const READ: EventLists = {
    agenda: [
      { id: "a", text: "A", done: false },
      { id: "b", text: "B", done: false },
    ],
    attachments: [
      { id: "l1", kind: "link", url: "https://a.example", title: "A" },
      { id: "l2", kind: "link", url: "https://b.example", title: "B" },
    ],
  };

  function setupStored(PATCH: ReturnType<typeof vi.fn>) {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["events", CHAPTER, "evt-1"], STORED);
    const Wrapper = createHookWrapper({
      client: { PATCH },
      queryClient,
      chapterId: CHAPTER,
    });
    const view = renderHook(() => useEventListsEditor("evt-1", READ), {
      wrapper: Wrapper,
    });
    return { ...view, queryClient };
  }

  it("sends an attachment of an unknown kind back in its place when another is removed", async () => {
    const PATCH = vi.fn().mockResolvedValue({ data: {}, error: undefined });
    const { result } = setupStored(PATCH);
    act(() =>
      result.current.change("attachments", (list) =>
        list.filter((link) => link.id !== "l2"),
      ),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EVENT_LISTS_SAVE_DELAY_MS);
    });
    expect(PATCH.mock.calls[0]?.[1].body.attachments).toEqual([
      { id: "l1", kind: "link", url: "https://a.example", title: "A" },
      { id: "t1", kind: "task", task_id: "task-9", title: "Task" },
    ]);
  });

  it("keeps them from the row the lists came from while the event's own read hasn't landed", async () => {
    const PATCH = vi.fn().mockResolvedValue({ data: {}, error: undefined });
    // A calendar row's copy, with nothing under the event's own key yet.
    const Wrapper = createHookWrapper({
      client: { PATCH },
      queryClient: new QueryClient(),
      chapterId: CHAPTER,
    });
    const { result } = renderHook(
      () => useEventListsEditor("evt-1", { ...READ, stored: STORED }),
      { wrapper: Wrapper },
    );
    expect(result.current.attachmentsHidden).toBe(1);
    act(() =>
      result.current.change("attachments", (list) =>
        list.filter((link) => link.id !== "l1"),
      ),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EVENT_LISTS_SAVE_DELAY_MS);
    });
    expect(PATCH.mock.calls[0]?.[1].body.attachments).toEqual([
      { id: "t1", kind: "task", task_id: "task-9", title: "Task" },
      { id: "l2", kind: "link", url: "https://b.example", title: "B" },
    ]);
  });

  it("counts what it keeps, so the Attach picker counts it toward the limit", () => {
    const { result } = setupStored(vi.fn());
    expect(result.current.attachmentsHidden).toBe(1);
  });

  it("keeps an agenda field this build doesn't read on the item it belongs to", async () => {
    const PATCH = vi.fn().mockResolvedValue({ data: {}, error: undefined });
    const { result } = setupStored(PATCH);
    act(() => result.current.change("agenda", check("a")));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EVENT_LISTS_SAVE_DELAY_MS);
    });
    expect(PATCH.mock.calls[0]?.[1].body.agenda).toEqual([
      { id: "a", text: "A", done: true, owner_id: "u-1" },
      { id: "b", text: "B", done: false },
    ]);
  });
});

describe("a change made on Calendar's row for the event (#7607)", () => {
  const mine = {
    id: "mine",
    kind: "link",
    url: "https://a.example/",
    title: "Mine",
  };
  const theirs = {
    id: "theirs",
    kind: "link",
    url: "https://b.example/",
    title: "Theirs",
  };
  const add = (list: EventLists["attachments"]) => [
    ...list,
    mine as EventLists["attachments"][number],
  ];
  const ids = (list: unknown) => (list as { id: string }[]).map(({ id }) => id);

  function held(client: Record<string, unknown>, onFailed = vi.fn()) {
    const Wrapper = createHookWrapper({
      client,
      queryClient: new QueryClient(),
      chapterId: CHAPTER,
    });
    const view = renderHook(
      (props: { held: boolean }) =>
        useEventListsEditor(
          "evt-1",
          { ...SERVER, stored: SERVER, held: props.held },
          { onFailed },
        ),
      { wrapper: Wrapper, initialProps: { held: true } },
    );
    return { ...view, onFailed };
  }
  // Another officer saved an attachment and an item the row doesn't have.
  const now = {
    id: "evt-1",
    agenda: [...SERVER.agenda, { id: "c", text: "C", done: false }],
    attachments: [theirs],
    agenda_revision: 7,
  };

  it("keeps an attachment another officer added since the row was read", async () => {
    const GET = vi.fn().mockResolvedValue({ data: now });
    const PATCH = vi.fn().mockResolvedValue({ data: now });
    const { result } = held({ GET, PATCH });
    act(() => result.current.change("attachments", add));
    expect(ids(result.current.attachments)).toEqual(["mine"]);
    await act(() => result.current.flush());
    expect(ids(PATCH.mock.calls[0]![1].body.attachments)).toEqual([
      "theirs",
      "mine",
    ]);
  });

  it("does so when the event's own read landed between the change and its save", async () => {
    const GET = vi.fn().mockResolvedValue({ data: now });
    const PATCH = vi.fn().mockResolvedValue({ data: now });
    const { result, rerender } = held({ GET, PATCH });
    act(() => result.current.change("agenda", check("a")));
    rerender({ held: false });
    await act(() => result.current.flush());
    const { body } = PATCH.mock.calls[0]![1];
    expect(ids(body.agenda)).toEqual(["a", "b", "c"]);
    expect(body.agenda[0].done).toBe(true);
    expect(body.agenda_revision).toBe(7);
  });

  it("saves nothing, and says so, when the event can't be read", async () => {
    const GET = vi.fn().mockResolvedValue({ error: { statusCode: 500 } });
    const PATCH = vi.fn();
    const { result, onFailed } = held({ GET, PATCH });
    act(() => result.current.change("attachments", add));
    await act(() => result.current.flush());
    expect(PATCH).not.toHaveBeenCalled();
    expect(onFailed.mock.calls[0]![1]).toEqual(new Set(["attachments"]));
    expect(result.current.attachments).toEqual([]);
  });

  it("asks for nothing extra once the event was read", async () => {
    const GET = vi.fn();
    const PATCH = vi.fn().mockResolvedValue({ data: now });
    const { result, rerender } = held({ GET, PATCH });
    rerender({ held: false });
    act(() => result.current.change("attachments", add));
    await act(() => result.current.flush());
    expect(GET).not.toHaveBeenCalled();
    expect(PATCH).toHaveBeenCalledTimes(1);
  });
});
