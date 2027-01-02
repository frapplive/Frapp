import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COUNCIL_EVENT_REFUSAL } from "@repo/validation";
import { COUNCIL_EVENT_WORDS as WORDS } from "./council-events";
import { dropAllKeptDrafts } from "./kept-drafts";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import {
  councilEventIsGone,
  useCouncilEvent,
  useCouncilEventActions,
  useCouncilEventForm,
} from "./use-council-events";
import { useCouncilVisit } from "./use-council-visits";
import { sayLateFailuresWith } from "./use-failure-line";

/** Making and running a council's event (#8909). */
const DETAIL = {
  id: "event-1",
  name: "Round table",
  description: null,
  location: null,
  starts_at: "2027-02-09T23:00:00.000Z",
  ends_at: "2027-02-10T00:00:00.000Z",
  chapter_ids: null,
  need_kind: "anyone",
  need_value: null,
  need_roles: [],
  check_in_open: false,
  check_in_used: false,
  chapters: [],
  people: 0,
};
const api = { GET: vi.fn(), POST: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() };
const queryClient = createTestQueryClient();
const wrapper = () =>
  createHookWrapper({ client: api, queryClient, chapterId: "council-1" });

beforeEach(() => {
  dropAllKeptDrafts();
  queryClient.clear();
  Object.values(api).forEach((call) => call.mockReset());
});

describe("New event", () => {
  const make = (onSaved = vi.fn(), settle = vi.fn()) => ({
    onSaved,
    settle,
    ...renderHook(
      () =>
        useCouncilEventForm({
          editing: null,
          onClose: vi.fn(),
          onSaved,
          settle,
        }),
      {
        wrapper: wrapper(),
      },
    ),
  });

  it("starts on the day it was opened from", () => {
    const { result } = renderHook(
      () =>
        useCouncilEventForm({
          editing: null,
          day: "2027-02-02",
          onClose: vi.fn(),
          onSaved: vi.fn(),
          settle: vi.fn(),
        }),
      { wrapper: wrapper() },
    );
    expect(result.current.draft).toMatchObject({
      date: "2027-02-02",
      endDate: "2027-02-02",
    });
    expect(result.current.changed).toBe(false);
  });

  it("keeps what was typed for one day out of another's form", () => {
    const openOn = (day: string) =>
      renderHook(
        () =>
          useCouncilEventForm({
            editing: null,
            day,
            onSaved: vi.fn(),
            settle: vi.fn(),
          }),
        { wrapper: wrapper() },
      );
    const first = openOn("2027-02-02");
    act(() => first.result.current.set({ name: "Round table" }));
    first.unmount();
    expect(openOn("2027-02-03").result.current.draft).toMatchObject({
      name: "",
      date: "2027-02-03",
    });
    expect(openOn("2027-02-02").result.current.draft.name).toBe("Round table");
  });

  it("sends once however often Create is pressed, and hands the event back", async () => {
    let answer: (value: unknown) => void = () => undefined;
    api.POST.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result, onSaved, settle } = make();
    expect(result.current.unmet).not.toBeNull();
    act(() => result.current.submit());
    expect(api.POST).not.toHaveBeenCalled();

    act(() => result.current.set({ name: "Round table" }));
    act(() => result.current.submit());
    await waitFor(() => expect(result.current.pending).toBe(true));
    act(() => result.current.submit());
    await act(async () => answer({ data: DETAIL }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(DETAIL));
    expect(settle).toHaveBeenCalledExactlyOnceWith(DETAIL);
    expect(api.POST).toHaveBeenCalledTimes(1);
  });

  it("says what is wrong with the times beside them, and asks nobody", () => {
    const { result } = make();
    act(() =>
      result.current.set({
        name: "Late",
        date: "2020-01-01",
        endDate: "2020-01-01",
      }),
    );
    act(() => result.current.submit());
    expect(result.current.problem).toBeTruthy();
    expect(api.POST).not.toHaveBeenCalled();
    act(() => result.current.set({ location: "Union" }));
    expect(result.current.problem).toBeNull();
  });

  it("keeps the form and says so when it didn't save", async () => {
    api.POST.mockResolvedValue({ error: { statusCode: 500, message: "no" } });
    const { result, onSaved } = make();
    act(() => result.current.set({ name: "Round table" }));
    act(() => result.current.submit());
    await waitFor(() => expect(result.current.failure).not.toBeNull());
    expect(result.current.draft.name).toBe("Round table");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("goes on once closed: kept and said if it failed, and moves nothing", async () => {
    const errorToast = vi.fn<
      (said: { line: string; retry?: () => void }) => number
    >(() => 1);
    sayLateFailuresWith({ errorToast, dismissToast: vi.fn(() => true) });
    let fail: (why: unknown) => void = () => undefined;
    api.POST.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    const { result, onSaved, settle, unmount } = make();
    act(() => result.current.set({ name: "Round table" }));
    act(() => result.current.submit());
    await waitFor(() => expect(result.current.pending).toBe(true));
    act(() => result.current.close());
    unmount();
    await act(async () => fail(new TypeError("Failed to fetch")));
    await waitFor(() => expect(errorToast).toHaveBeenCalledOnce());
    sayLateFailuresWith(null);
    expect(make().result.current.draft.name).toBe("Round table");
    api.POST.mockResolvedValue({ data: DETAIL });
    act(() => errorToast.mock.calls[0]![0].retry!());
    await waitFor(() => expect(settle).toHaveBeenCalledWith(DETAIL));
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("opens again on what was typed, and lets it go", () => {
    const first = make();
    act(() => first.result.current.set({ name: "Half done" }));
    first.unmount();
    const again = make();
    expect(again.result.current.draft.name).toBe("Half done");
    act(() => again.result.current.discard());
    expect(again.result.current.draft.name).toBe("");
    again.unmount();
    expect(make().result.current.draft.name).toBe("");
  });

  it("opens empty after it was closed", () => {
    const first = make();
    act(() => first.result.current.set({ name: "Not this one" }));
    act(() => first.result.current.close());
    first.unmount();
    expect(make().result.current.draft.name).toBe("");
  });
});

describe("what an officer does to one", () => {
  const act1 = (tell = vi.fn()) => ({
    tell,
    ...renderHook(() => useCouncilEventActions("event-1", tell), {
      wrapper: wrapper(),
    }),
  });

  it("shows check-in as asked while it is on its way, and says when it failed", async () => {
    let answer: (value: unknown) => void = () => undefined;
    api.PUT.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result, tell } = act1();
    act(() => result.current.setCheckIn(true));
    await waitFor(() => expect(result.current.checkInAsked).toBe(true));
    await act(async () =>
      answer({ error: { statusCode: 500, message: "no" } }),
    );
    await waitFor(() => expect(result.current.checkInAsked).toBeNull());
    expect(tell).toHaveBeenCalledWith(
      expect.stringContaining(WORDS.checkInFailed),
      "failed",
      expect.any(Function),
    );
  });

  it("counts an event someone else already deleted as deleted", async () => {
    api.DELETE.mockResolvedValue({
      error: {
        statusCode: 404,
        code: COUNCIL_EVENT_REFUSAL.notFound,
        message: "gone",
      },
    });
    const { result } = act1();
    await act(() => result.current.remove());
    api.DELETE.mockResolvedValue({ error: { statusCode: 500, message: "no" } });
    await expect(act(() => result.current.remove())).rejects.toBeTruthy();
  });

  it("hands the whole sheet to whatever writes the file", async () => {
    const people = [{ id: "p", name: "Sam" }];
    api.GET.mockResolvedValue({ data: people });
    const { result } = act1();
    const save = vi.fn();
    act(() => result.current.download(save));
    await waitFor(() => expect(save).toHaveBeenCalledWith(people));
  });
});

describe("an event deleted while its page is open", () => {
  it.each([
    ["the council's", useCouncilEvent],
    ["a chapter's", useCouncilVisit],
  ])("leaves nothing on %s page", async (_whose, useRead) => {
    api.GET.mockResolvedValue({ data: DETAIL });
    const { result } = renderHook(() => useRead("event-1"), {
      wrapper: wrapper(),
    });
    await waitFor(() => expect(result.current.data).toBeDefined());
    api.GET.mockResolvedValue({
      error: { statusCode: 404, code: COUNCIL_EVENT_REFUSAL.notFound },
    });
    await act(async () => void (await result.current.refetch()));
    await waitFor(() =>
      expect(councilEventIsGone(result.current.error)).toBe(true),
    );
    expect(result.current.data).toBeUndefined();
  });
});
