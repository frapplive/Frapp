import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  COUNCIL_CHECK_IN_REFUSAL,
  COUNCIL_EVENT_REFUSAL,
} from "@repo/validation";
import type { CouncilCheckInStart } from "./council-check-in";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import {
  useCouncilCheckInForm,
  useCouncilScan,
  useCouncilScreen,
} from "./use-council-check-in";

/** A scan and the short form (#8909), with the API a stand-in at the client. */
const START: CouncilCheckInStart = {
  pass: "pass-1",
  event: { id: "event-1", name: "Hazing prevention" },
  council: {
    id: "c",
    name: "Interfraternity Council",
    mark_text: "IFC",
    color: "#3E7BD6",
  },
  chapters: [{ id: "chi", name: "Chi Phi", mark_text: null, color: "#C2473D" }],
  roles: [],
};
const DONE = {
  event: START.event,
  council: START.council,
  chapter: START.chapters[0]!,
  checked_in_at: "2027-02-02T19:04:00.000Z",
  already: false,
};
const HERE = {
  ...DONE,
  check_in_id: "x",
  need_kind: "number",
  needed: 8,
  here: 1,
  here_people: [],
};

const post = vi.fn();
const sent = (path: string) =>
  post.mock.calls.filter(([called]) => called === path);
const answers = (by: Record<string, unknown>) =>
  post.mockImplementation((path: string) => {
    const step = path.split("/").at(-1)!;
    return Promise.resolve(by[step]);
  });
const refusal = (code: string) => ({
  error: { statusCode: 403, code, message: "no" },
});

const wrapper = () =>
  createHookWrapper({
    client: { POST: post },
    queryClient: createTestQueryClient(),
  });
const scan = (over: Partial<Parameters<typeof useCouncilScan>[0]> = {}) =>
  renderHook(
    (props: Partial<Parameters<typeof useCouncilScan>[0]>) =>
      useCouncilScan({
        eventId: "event-1",
        token: "code-1",
        signedIn: true,
        ...over,
        ...props,
      }),
    { wrapper: wrapper(), initialProps: {} },
  );

beforeEach(() => {
  post.mockReset();
});

describe("a scan", () => {
  it("checks a member in with the pass the code became", async () => {
    answers({ start: { data: START }, mine: { data: { here: HERE } } });
    const { result } = scan();
    await waitFor(() => expect(result.current.at).toBe("here"));
    expect(sent("/v1/council-check-ins/mine")).toEqual([
      [
        expect.anything(),
        expect.objectContaining({
          body: { event_id: "event-1", pass: "pass-1" },
        }),
      ],
    ]);
  });

  it("gives the form to someone in none of the event's chapters", async () => {
    answers({ start: { data: START }, mine: { data: { here: null } } });
    const { result } = scan();
    await waitFor(() => expect(result.current.at).toBe("form"));
  });

  it("waits to know who it is before showing anyone the form", async () => {
    answers({ start: { data: START }, mine: { data: { here: HERE } } });
    const { result, rerender } = scan({ signedIn: null });
    await waitFor(() =>
      expect(sent("/v1/council-check-ins/start")).toHaveLength(1),
    );
    expect(result.current.at).toBe("loading");
    rerender({ signedIn: false });
    await waitFor(() => expect(result.current.at).toBe("form"));
    expect(sent("/v1/council-check-ins/mine")).toHaveLength(0);
  });

  it("uses a pass kept from before signing in, not the code that has changed", async () => {
    answers({
      start: refusal(COUNCIL_CHECK_IN_REFUSAL.code),
      mine: { data: { here: HERE } },
    });
    const { result } = scan({ kept: START });
    await waitFor(() => expect(result.current.at).toBe("here"));
    expect(sent("/v1/council-check-ins/start")).toHaveLength(0);
  });

  it.each([
    [COUNCIL_CHECK_IN_REFUSAL.code, "changed", false],
    [COUNCIL_CHECK_IN_REFUSAL.closed, "closed", true],
    [COUNCIL_EVENT_REFUSAL.notFound, "gone", false],
  ])("says why for %s, asking once", async (code, why, again) => {
    answers({ start: refusal(code) });
    const { result } = scan();
    await waitFor(() =>
      expect(result.current).toMatchObject({ at: "refused", why }),
    );
    expect(sent("/v1/council-check-ins/start")).toHaveLength(1);
    expect("again" in result.current && !!result.current.again).toBe(again);
  });

  it("sends the same code again once check-in has opened", async () => {
    answers({ start: refusal(COUNCIL_CHECK_IN_REFUSAL.closed) });
    const { result } = scan();
    await waitFor(() => expect(result.current.at).toBe("refused"));
    answers({ start: { data: START }, mine: { data: { here: HERE } } });
    act(() => {
      if (result.current.at === "refused") result.current.again?.run();
    });
    await waitFor(() => expect(result.current.at).toBe("here"));
    expect(sent("/v1/council-check-ins/start")).toHaveLength(2);
  });

  it("drops a kept pass that has run out when the code is sent again", async () => {
    answers({ mine: refusal(COUNCIL_CHECK_IN_REFUSAL.code) });
    const { result } = scan({ kept: START });
    await waitFor(() => expect(result.current.at).toBe("refused"));
    answers({
      start: { data: { ...START, pass: "pass-2" } },
      mine: { data: { here: HERE } },
    });
    act(() => {
      if (result.current.at === "refused") result.current.again?.run();
    });
    await waitFor(() => expect(result.current.at).toBe("here"));
    expect(sent("/v1/council-check-ins/mine").at(-1)?.[1].body.pass).toBe(
      "pass-2",
    );
  });
});

describe("the short form", () => {
  const form = (start = START) =>
    renderHook(() => useCouncilCheckInForm(start), { wrapper: wrapper() });

  it("sends a trimmed name and keeps the chapter for the next person", async () => {
    answers({ typed: { data: DONE } });
    const { result } = form();
    act(() => result.current.submit());
    expect(post).not.toHaveBeenCalled();
    act(() => result.current.change({ name: " Sam Ortiz ", chapterId: "chi" }));
    act(() => result.current.submit());
    await waitFor(() => expect(result.current.done?.name).toBe("Sam Ortiz"));
    expect(post).toHaveBeenCalledWith("/v1/council-check-ins/typed", {
      body: {
        event_id: "event-1",
        pass: "pass-1",
        name: "Sam Ortiz",
        chapter_id: "chi",
        role: null,
      },
    });
    act(() => result.current.someoneElse());
    expect(result.current.done).toBeNull();
    expect(result.current.draft).toEqual({
      name: "",
      chapterId: "chi",
      role: null,
    });
  });

  it("sends None of these as no role", async () => {
    answers({ typed: { data: DONE } });
    const { result } = form({ ...START, roles: ["President"] });
    act(() =>
      result.current.change({ name: "Sam", chapterId: "chi", role: "" }),
    );
    act(() => result.current.submit());
    await waitFor(() => expect(result.current.done).not.toBeNull());
    expect(post.mock.calls[0]![1].body.role).toBeNull();
  });

  it("keeps what was typed when it doesn't send, and ends when check-in closed", async () => {
    answers({ typed: { error: { statusCode: 500, message: "no" } } });
    const { result } = form();
    act(() => result.current.change({ name: "Sam", chapterId: "chi" }));
    act(() => result.current.submit());
    await waitFor(() => expect(result.current.failure).not.toBeNull());
    expect(result.current.draft.name).toBe("Sam");
    answers({ typed: refusal(COUNCIL_CHECK_IN_REFUSAL.closed) });
    act(() => result.current.submit());
    await waitFor(() => expect(result.current.refused).toBe("closed"));
  });
});

describe("the code on a screen", () => {
  const screenOf = (url: string) => ({
    data: {
      open: true,
      code: { url, rotates_in_ms: 20_000, window_ms: 30_000 },
      people: 1,
      chapters: [],
    },
  });

  it("is read again each time it is put up, never the last one shown", async () => {
    const get = vi.fn().mockResolvedValueOnce(screenOf("first"));
    const shown = {
      wrapper: createHookWrapper({
        client: { GET: get },
        queryClient: createTestQueryClient(),
      }),
    };
    const once = renderHook(() => useCouncilScreen("key"), shown);
    await waitFor(() => expect(once.result.current.state).toBe("code"));
    once.unmount();
    await new Promise((done) => setTimeout(done, 5));
    get.mockResolvedValueOnce(screenOf("second"));
    const again = renderHook(() => useCouncilScreen("key"), shown);
    expect(again.result.current.data).toBeUndefined();
    await waitFor(() =>
      expect(again.result.current.data?.code?.url).toBe("second"),
    );
    expect(get.mock.calls.at(-1)![1].params.query).toEqual({ opening: "true" });
  });

  it("waits for its key", () => {
    const get = vi.fn();
    const { result } = renderHook(() => useCouncilScreen(null), {
      wrapper: createHookWrapper({
        client: { GET: get },
        queryClient: createTestQueryClient(),
      }),
    });
    expect(result.current.state).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });
});
