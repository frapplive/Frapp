/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createHookWrapper } from "./test-utils";
import {
  useCloseTeamReport,
  useStopReportedPerson,
  useTeamReports,
} from "./use-team-reports";

const ok = (data: unknown) => ({
  data,
  response: new Response(null, { status: 200 }),
});
const refused = (statusCode: number) => ({
  error: { statusCode, message: "no" },
  response: new Response(null, { status: statusCode }),
});

/** Two pages of reports, the newest first. */
function setup(send = vi.fn(async (): Promise<unknown> => ok(undefined))) {
  const GET = vi.fn(
    async (
      _path: string,
      { params }: { params: { query: { before?: string } } },
    ) =>
      ok(
        params.query.before
          ? { reports: [{ id: "r1" }], next: null }
          : { reports: [{ id: "r2" }], next: "after-r2" },
      ),
  );
  const { result } = renderHook(
    () => ({
      list: useTeamReports("open"),
      close: useCloseTeamReport(),
      stop: useStopReportedPerson(),
    }),
    {
      wrapper: createHookWrapper({
        client: { GET, POST: send, PUT: send },
        chapterId: null,
      }),
    },
  );
  return { GET, send, result };
}

describe("the team's reports", () => {
  it("reads without a chapter, and pages by what the server said comes next", async () => {
    const { GET, result } = setup();
    await waitFor(() => expect(result.current.list.hasNextPage).toBe(true));
    await act(() => result.current.list.fetchNextPage());
    await waitFor(() => expect(result.current.list.hasNextPage).toBe(false));
    expect(GET.mock.calls.map(([, { params }]) => params.query)).toEqual([
      { view: "open" },
      { view: "open", before: "after-r2" },
    ]);
  });

  it("sends an action once and reads the list again when it was already done", async () => {
    const { GET, send, result } = setup(vi.fn(async () => refused(409)));
    await waitFor(() => expect(result.current.list.isSuccess).toBe(true));
    await act(async () => {
      await expect(result.current.close.mutateAsync("r2")).rejects.toThrow();
    });
    expect(send).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(GET.mock.calls.length).toBeGreaterThan(1));
  });

  it("stops who wrote it for as long as was picked", async () => {
    const { send, result } = setup();
    await act(() =>
      result.current.stop.mutateAsync({ id: "r2", length: "week" }),
    );
    expect(send).toHaveBeenCalledWith(
      "/v1/team/reports/{id}/stop",
      expect.objectContaining({ body: { for: "week" } }),
    );
  });
});
