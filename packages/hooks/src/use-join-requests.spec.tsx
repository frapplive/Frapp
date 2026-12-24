import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { joinRequestName, useJoinRequests } from "./use-join-requests";

/** Who asked to join a council, over its Invited list (#8757). */
const h = vi.hoisted(() => ({
  kind: "council",
  api: { GET: vi.fn(), POST: vi.fn() },
}));
vi.mock("./use-frapp-client", () => ({
  useFrappClient: () => h.api,
  useActiveChapterId: () => "council-1",
}));
vi.mock("./use-chapters", () => ({
  useCurrentChapter: () => ({ data: { id: "council-1", kind: h.kind } }),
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
  h.kind = "council";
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
    h.kind = "chapter";
    const { result } = draw();
    expect(result.current).toMatchObject({ rows: [], loading: false });
    expect(h.api.GET).not.toHaveBeenCalled();
  });
});

describe("joinRequestName", () => {
  it("is their name, else the address they proved", () => {
    expect(joinRequestName(ROW)).toBe("Sam Reyes");
    expect(joinRequestName({ ...ROW, name: null })).toBe("sam@northfield.edu");
  });
});
