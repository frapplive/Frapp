import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChapterCouncilMatches } from "./council-officers";
import { useDecideCouncilChapter } from "./use-council-chapters";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import {
  councilOfficerKeys,
  useCouncilEmailSwitch,
  useCouncilMatches,
  useCouncilOfficers,
} from "./use-council-officers";

/** A chapter's side of its council's Officers list (#8921). */
const COUNCIL = { id: "c", name: "Interfraternity Council" };
const MATCHES: ChapterCouncilMatches = {
  councils: [COUNCIL],
  school: { name: "RPI" },
  jobs: [{ job: "Recruitment chair", state: "open", role_ids: [] }],
  roles: [
    { id: "r1", name: "Rush Chair", people: ["Jordan Ellis"] },
    { id: "r2", name: "Rush Assistant", people: [] },
  ],
};
const saved = (role_ids: string[]): ChapterCouncilMatches => ({
  ...MATCHES,
  jobs: [{ job: "Recruitment chair", state: "matched", role_ids }],
});
const api = { GET: vi.fn(), PATCH: vi.fn(), PUT: vi.fn() };
const queryClient = createTestQueryClient();
const wrapper = () =>
  createHookWrapper({ client: api, queryClient, chapterId: "chapter-1" });

beforeEach(() => {
  queryClient.clear();
  api.GET.mockReset();
  api.PUT.mockReset();
});

describe("useCouncilMatches", () => {
  const open = async (say = vi.fn()) => {
    api.GET.mockResolvedValue({ data: MATCHES });
    const { result } = renderHook(() => useCouncilMatches(say), {
      wrapper: wrapper(),
    });
    await waitFor(() => expect(result.current.read).toBe(true));
    return { result, say };
  };
  const answers: ((value: unknown) => void)[] = [];
  const held = () => new Promise((resolve) => answers.push(resolve));

  it("sends quick presses in order, each on top of the last", async () => {
    answers.length = 0;
    api.PUT.mockImplementation(held);
    const { result } = await open();
    act(() => result.current.toggle("Recruitment chair", "r1"));
    await waitFor(() =>
      expect(result.current.jobs[0]?.shown).toBe("Rush Chair"),
    );
    act(() => result.current.toggle("Recruitment chair", "r2"));
    await waitFor(() => expect(result.current.jobs[0]?.shown).toBe("2 roles"));
    expect(api.PUT).toHaveBeenCalledTimes(1);

    // The first answer knows nothing of the second press, so it isn't drawn.
    await act(async () => answers[0]!({ data: saved(["r1"]) }));
    expect(result.current.jobs[0]?.shown).toBe("2 roles");
    await waitFor(() => expect(api.PUT).toHaveBeenCalledTimes(2));
    expect(api.PUT.mock.calls[1]![1]).toEqual({
      body: { job: "Recruitment chair", role_ids: ["r1", "r2"], none: false },
    });
    await act(async () => answers[1]!({ data: saved(["r1", "r2"]) }));
    expect(result.current.jobs[0]?.shown).toBe("2 roles");
  });

  it("is headed for whoever reads it, and read by nobody with no school", async () => {
    const { result } = await open();
    expect(result.current.title).toBe("Officers your council can email");
    const show = (data: Partial<ChapterCouncilMatches>) =>
      act(() =>
        queryClient.setQueryData(councilOfficerKeys.matches("chapter-1"), {
          ...MATCHES,
          ...data,
        }),
      );
    show({ councils: [] });
    await waitFor(() =>
      expect(result.current).toMatchObject({
        read: true,
        title: "Officers other chapters can message",
      }),
    );
    show({ councils: [], school: null });
    await waitFor(() => expect(result.current.read).toBe(false));
  });

  it("reads the council's events again, since a role fills them", async () => {
    queryClient.setQueryData(["council-visits", "chapter-1", "list"], []);
    api.PUT.mockResolvedValue({ data: saved(["r1"]) });
    const { result } = await open();
    act(() => result.current.toggle("Recruitment chair", "r1"));
    await waitFor(() =>
      expect(
        queryClient.getQueryState(["council-visits", "chapter-1", "list"])
          ?.isInvalidated,
      ).toBe(true),
    );
  });

  it("goes back to what the server holds when one fails, and says so", async () => {
    api.PUT.mockResolvedValue({ error: { statusCode: 500 } });
    const { result, say } = await open();
    act(() => result.current.toggle("Recruitment chair", "r1"));
    await waitFor(() => expect(say).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(result.current.jobs[0]?.shown).toBeNull());
  });
});

describe("useCouncilEmailSwitch", () => {
  it("is not there for someone whose email no council gets", async () => {
    api.GET.mockResolvedValue({ data: { councils: [], shared: true } });
    const { result } = renderHook(() => useCouncilEmailSwitch(vi.fn()), {
      wrapper: wrapper(),
    });
    await waitFor(() => expect(api.GET).toHaveBeenCalled());
    expect(result.current).toBeNull();
  });

  it("goes back when it couldn't be saved", async () => {
    api.GET.mockResolvedValue({ data: { councils: [COUNCIL], shared: true } });
    api.PUT.mockResolvedValue({ error: { statusCode: 500 } });
    const say = vi.fn();
    const { result } = renderHook(() => useCouncilEmailSwitch(say), {
      wrapper: wrapper(),
    });
    const shown = () => {
      const share = result.current;
      return share && !share.failed ? share : null;
    };
    await waitFor(() => expect(shown()?.shared).toBe(true));
    expect(shown()?.label).toBe(
      "Share your email with Interfraternity Council",
    );
    act(() => shown()?.set(false));
    await waitFor(() => expect(say).toHaveBeenCalledTimes(1));
    expect(shown()?.shared).toBe(true);
  });

  it("says so when it couldn't be read, and tries again", async () => {
    api.GET.mockResolvedValue({ error: { statusCode: 500 } });
    const { result } = renderHook(() => useCouncilEmailSwitch(vi.fn()), {
      wrapper: wrapper(),
    });
    await waitFor(() => expect(result.current?.failed).toBe(true));
    api.GET.mockResolvedValue({ data: { councils: [COUNCIL], shared: true } });
    act(() => {
      if (result.current?.failed) result.current.retry();
    });
    await waitFor(() => expect(result.current?.failed).toBe(false));
  });
});

describe("removing a chapter", () => {
  it("takes its officers off the list at once", async () => {
    api.GET.mockResolvedValue({ data: [{ chapter: { id: "x" }, jobs: [] }] });
    const { result, rerender } = renderHook(
      ({ officers }) => ({
        list: useCouncilOfficers({ enabled: officers }),
        decide: useDecideCouncilChapter(),
      }),
      { wrapper: wrapper(), initialProps: { officers: true } },
    );
    await waitFor(() => expect(result.current.list.data).toHaveLength(1));
    rerender({ officers: false });
    api.PATCH.mockResolvedValue({ data: {} });
    await act(() =>
      result.current.decide.mutateAsync({ linkId: "l", status: "ended" }),
    );
    await waitFor(() => expect(result.current.list.data).toBeUndefined());
  });
});
