import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ChapterCouncilMatches } from "./council-officers";
import { createHookWrapper, createTestQueryClient } from "./test-utils";
import {
  useCouncilEmailSwitch,
  useCouncilMatches,
} from "./use-council-officers";

/** A chapter's side of its council's Officers list (#8921). */
const COUNCIL = { id: "c", name: "Interfraternity Council" };
const MATCHES: ChapterCouncilMatches = {
  councils: [COUNCIL],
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
const api = { GET: vi.fn(), PUT: vi.fn() };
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
    await waitFor(() => expect(result.current?.shared).toBe(true));
    expect(result.current?.label).toBe(
      "Share your email with Interfraternity Council",
    );
    act(() => result.current?.set(false));
    await waitFor(() => expect(say).toHaveBeenCalledTimes(1));
    expect(result.current?.shared).toBe(true);
  });
});
