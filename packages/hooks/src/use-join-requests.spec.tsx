import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  joinRequestName,
  useJoinRequests,
  useMarkJoinRequestNoticesSeen,
} from "./use-join-requests";
import { notificationKeys } from "./use-notifications";

/** Who asked to join a council, over its Invited list (#8757). */
const h = vi.hoisted(() => ({
  /** What the space's own read says. */
  current: {} as { data?: { kind: string }; isError?: boolean },
  api: { GET: vi.fn(), POST: vi.fn() },
}));
vi.mock("./use-frapp-client", () => ({
  useFrappClient: () => h.api,
  useActiveChapterId: () => "council-1",
}));
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => h.current,
}));

const ROW = {
  id: "ask-1",
  name: "Sam Reyes",
  school_email: "sam@northfield.edu",
  asked_at: "2026-12-22T15:00:00Z",
};
const tell = vi.fn();

function draw() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return {
    ...renderHook(() => useJoinRequests(tell), { wrapper }),
    invalidate,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  h.current = { data: { kind: "council" } };
  h.api.GET.mockResolvedValue({ data: [ROW] });
  h.api.POST.mockResolvedValue({});
});

describe("useJoinRequests", () => {
  it("invites someone, says so, and reads both lists again", async () => {
    const { result, invalidate } = draw();
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.rows).toEqual([ROW]));
    act(() => result.current.invite(ROW));
    await waitFor(() =>
      expect(tell).toHaveBeenCalledWith("Invite sent to Sam Reyes"),
    );
    expect(h.api.POST).toHaveBeenCalledWith(
      "/v1/council/join-requests/{requestId}/accept",
      { params: { path: { requestId: "ask-1" } } },
    );
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: ["invites", "council-1"],
    });
    expect(h.api.GET).toHaveBeenCalledTimes(2);
  });

  it("puts one away without a word", async () => {
    const { result } = draw();
    await waitFor(() => expect(result.current.rows).toHaveLength(1));
    h.api.GET.mockResolvedValue({ data: [] });
    act(() => result.current.dismiss(ROW));
    await waitFor(() => expect(result.current.rows).toEqual([]));
    expect(h.api.POST.mock.calls[0]![0]).toBe(
      "/v1/council/join-requests/{requestId}/dismiss",
    );
    expect(tell).not.toHaveBeenCalled();
  });

  it("says a failure, and reads again in case someone else answered", async () => {
    h.api.POST.mockResolvedValue({ error: { statusCode: 500 } });
    const { result } = draw();
    await waitFor(() => expect(result.current.rows).toHaveLength(1));
    act(() => result.current.invite(ROW));
    await waitFor(() => expect(tell).toHaveBeenCalled());
    expect(tell.mock.calls[0]![0]).toContain("Couldn't send the invite.");
    expect(tell.mock.calls[0]![1]).toBe("failed");
    await waitFor(() => expect(h.api.GET).toHaveBeenCalledTimes(2));
  });

  it("answers two rows at once, each saying how it went", async () => {
    const other = { ...ROW, id: "ask-2", name: "Ada Park" };
    h.api.GET.mockResolvedValue({ data: [ROW, other] });
    const landed: Array<() => void> = [];
    h.api.POST.mockImplementation(
      () => new Promise((resolve) => landed.push(() => resolve({}))),
    );
    const { result } = draw();
    await waitFor(() => expect(result.current.rows).toHaveLength(2));
    act(() => result.current.invite(ROW));
    act(() => result.current.invite(other));
    // A second press on a row on its way does nothing.
    act(() => result.current.invite(ROW));
    expect(result.current.inviting(ROW)).toBe(true);
    expect(result.current.inviting(other)).toBe(true);
    await waitFor(() => expect(landed).toHaveLength(2));
    await act(async () => landed.forEach((land) => land()));
    expect(tell.mock.calls.map(([line]) => line)).toEqual([
      "Invite sent to Sam Reyes",
      "Invite sent to Ada Park",
    ]);
    expect(result.current.inviting(ROW)).toBe(false);
  });

  it("says a read that failed, and reads it again", async () => {
    h.api.GET.mockResolvedValueOnce({ error: { statusCode: 500 } });
    const { result } = draw();
    await waitFor(() => expect(result.current.failed).toBe(true));
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.rows).toEqual([ROW]));
    expect(result.current.failed).toBe(false);
  });

  it("reads nothing in a chapter", () => {
    h.current = { data: { kind: "chapter" } };
    const { result } = draw();
    expect(result.current).toMatchObject({ rows: [], loading: false });
    expect(h.api.GET).not.toHaveBeenCalled();
  });
});

describe("the notices of who asked (#9332)", () => {
  const notice = (id: string, target: Record<string, string>) => ({
    id,
    read_at: null as string | null,
    created_at: "2026-12-22T15:00:00Z",
    data: { target },
  });
  const askOf = (id: string) =>
    notice(id, { screen: "members", view: "invited" });
  const JOINED = notice("joined", { screen: "members", memberUserId: "u-9" });
  const ADA = { ...ROW, id: "ask-2", name: "Ada Park" };
  const response = { ok: true, status: 200 };

  /** The Invited list with its reader, `held` being who it last knew asked. */
  function open(asks: () => Promise<unknown>, held?: unknown[]) {
    let notices = [askOf("n-1"), JOINED];
    const reads: string[][] = [];
    h.api.GET.mockImplementation(async (path: string) =>
      path === "/v1/council/join-requests"
        ? asks()
        : { data: notices, response },
    );
    h.api.POST.mockImplementation(
      async (_path: string, { body }: { body: { ids: string[] } }) => {
        const read_at = "2026-12-22T15:01:00Z";
        reads.push(body.ids);
        notices = notices.map((row) =>
          body.ids.includes(row.id) ? { ...row, read_at } : row,
        );
        return { data: { read_at, updated: body.ids.length }, response };
      },
    );
    // Both apps hold a read a while, so drawing a list doesn't read it again.
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
    });
    if (held)
      client.setQueryData(["council", "council-1", "join-requests"], held);
    const hook = renderHook(
      () => {
        useMarkJoinRequestNoticesSeen();
        return useJoinRequests(tell);
      },
      {
        wrapper: ({ children }: { children: ReactNode }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );
    return {
      ...hook,
      reads,
      settled: () => waitFor(() => expect(client.isFetching()).toBe(0)),
      /** As the realtime ping has the notices read again. */
      arrive: async (row: ReturnType<typeof askOf>) => {
        notices = [row, ...notices];
        await act(() =>
          client.invalidateQueries({ queryKey: notificationKeys.all }),
        );
      },
    };
  }

  it("are read by id once, and no other notice with them", async () => {
    const { reads, settled } = open(async () => ({ data: [ROW] }));
    await waitFor(() => expect(reads).toEqual([["n-1"]]));
    await settled();
    expect(reads).toHaveLength(1);
  });

  it("wait for a list older than the ask to show it", async () => {
    let land: (answer: unknown) => void = () => {};
    const { result, reads } = open(
      () => new Promise((resolve) => (land = resolve)),
      [],
    );
    await waitFor(() => expect(result.current.retrying).toBe(true));
    expect(result.current.rows).toEqual([]);
    expect(reads).toEqual([]);
    await act(async () => land({ data: [ROW] }));
    await waitFor(() => expect(reads).toEqual([["n-1"]]));
    expect(result.current.rows).toEqual([ROW]);
  });

  it("bring in who asks while the list is open", async () => {
    let asked = [ROW];
    const { result, reads, arrive } = open(async () => ({ data: asked }));
    await waitFor(() => expect(reads).toEqual([["n-1"]]));
    asked = [ROW, ADA];
    await arrive(askOf("n-2"));
    await waitFor(() => expect(reads).toEqual([["n-1"], ["n-2"]]));
    expect(result.current.rows).toEqual([ROW, ADA]);
  });

  it("stay unread when the list couldn't be read again", async () => {
    const { result, reads, settled } = open(
      async () => ({ error: { statusCode: 503 } }),
      [],
    );
    await waitFor(() => expect(result.current.error).toBeTruthy());
    await settled();
    expect(reads).toEqual([]);
  });

  it("stay unread when the officer leaves before it answers", async () => {
    let land: (answer: unknown) => void = () => {};
    const { result, reads, unmount } = open(
      () => new Promise((resolve) => (land = resolve)),
      [],
    );
    await waitFor(() => expect(result.current.retrying).toBe(true));
    unmount();
    await act(async () => land({ data: [ROW] }));
    expect(reads).toEqual([]);
  });

  it("are read only over a list that was read, when the space's own read failed", async () => {
    h.current = { isError: true };
    const { result, reads } = open(async () => ({ data: [ROW] }));
    await waitFor(() => expect(reads).toEqual([["n-1"]]));
    expect(result.current.rows).toEqual([ROW]);
  });
});

describe("joinRequestName", () => {
  it("is their name, else the address they proved", () => {
    expect(joinRequestName(ROW)).toBe("Sam Reyes");
    expect(joinRequestName({ ...ROW, name: null })).toBe("sam@northfield.edu");
  });
});
