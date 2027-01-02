/** @vitest-environment jsdom */
import { QueryClient } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RequestTimeoutError } from "@repo/api-sdk";
import {
  EVENT_CREATE_UNCONFIRMED,
  eventsQueryKey,
  useCreateEvent,
  useDeleteEvent,
  useEvent,
  useUpdateEvent,
} from "./use-events";
import { createHookWrapper } from "./test-utils";

function renderWithClient(client: unknown) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  const { result } = renderHook(() => useCreateEvent(), {
    wrapper: wrapperFor(client, queryClient),
  });
  return { result, queryClient };
}

function wrapperFor(
  client: unknown,
  queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  }),
) {
  return createHookWrapper({
    client,
    queryClient,
    displayName: "EventsHookWrapper",
  });
}

const body = {
  name: "Formal",
  start_time: "2026-11-20T23:00:00.000Z",
  end_time: "2026-11-21T01:00:00.000Z",
  point_value: 10,
  is_mandatory: false,
};

describe("useCreateEvent", () => {
  it("resolves the created event on a 2xx", async () => {
    const created = { id: "e1", card_posted: true };
    const POST = vi.fn().mockResolvedValue({
      data: created,
      error: undefined,
      response: { status: 201, ok: true },
    });
    const { result } = renderHook(() => useCreateEvent(), {
      wrapper: wrapperFor({ POST }),
    });

    await act(async () => {
      await expect(result.current.mutateAsync(body)).resolves.toEqual(created);
    });
  });

  it("rejects as unconfirmed on a gateway 502 that carries an HTML page", async () => {
    const POST = vi.fn().mockResolvedValue({
      data: undefined,
      error: "<html>Bad Gateway</html>",
      response: { status: 502, ok: false },
    });
    const { result } = renderHook(() => useCreateEvent(), {
      wrapper: wrapperFor({ POST }),
    });

    await act(async () => {
      await expect(result.current.mutateAsync(body)).rejects.toThrow(
        EVENT_CREATE_UNCONFIRMED,
      );
    });
  });

  it("rejects with the API's own refusal on a 4xx", async () => {
    const refusal = { statusCode: 403, message: "Forbidden" };
    const POST = vi.fn().mockResolvedValue({
      data: undefined,
      error: refusal,
      response: { status: 403, ok: false },
    });
    const { result } = renderHook(() => useCreateEvent(), {
      wrapper: wrapperFor({ POST }),
    });

    await act(async () => {
      await expect(result.current.mutateAsync(body)).rejects.toBe(refusal);
    });
  });

  it("refetches the events list after an unconfirmed create, so the event shows if it saved", async () => {
    const POST = vi.fn().mockResolvedValue({
      data: undefined,
      error: undefined,
      response: { status: 504, ok: false },
    });
    const { result, queryClient } = renderWithClient({ POST });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");

    await act(async () => {
      await result.current.mutateAsync(body).catch(() => undefined);
    });

    expect(
      invalidate.mock.calls.some(
        ([filters]) =>
          (filters?.queryKey as unknown[] | undefined)?.[0] === "events",
      ),
    ).toBe(true);
  });

  it("rejects as unconfirmed, and sends it once, when the client gave up waiting (#3433)", async () => {
    const POST = vi.fn().mockRejectedValue(new RequestTimeoutError());
    // Web's default: retry a lost answer twice. The create opts out.
    const retrying = new QueryClient({
      defaultOptions: { mutations: { retry: 2, retryDelay: 0 } },
    });
    const { result } = renderHook(() => useCreateEvent(), {
      wrapper: wrapperFor({ POST }, retrying),
    });

    await act(async () => {
      await expect(result.current.mutateAsync(body)).rejects.toThrow(
        EVENT_CREATE_UNCONFIRMED,
      );
    });
    expect(POST).toHaveBeenCalledTimes(1);
  });

  it("rejects as unconfirmed on an empty-bodied 4xx the client settled to a bare status (#3394)", async () => {
    const POST = vi.fn().mockResolvedValue({
      data: undefined,
      error: { statusCode: 499, message: undefined },
      response: { status: 499, ok: false },
    });
    const { result } = renderHook(() => useCreateEvent(), {
      wrapper: wrapperFor({ POST }),
    });

    await act(async () => {
      await expect(result.current.mutateAsync(body)).rejects.toThrow(
        EVENT_CREATE_UNCONFIRMED,
      );
    });
  });

  it.each([undefined, ""])(
    "rejects as unconfirmed on an empty-bodied 5xx (error %j), not as a create (#1717)",
    async (error) => {
      const POST = vi.fn().mockResolvedValue({
        data: undefined,
        error,
        response: { status: 504, ok: false },
      });
      const { result } = renderHook(() => useCreateEvent(), {
        wrapper: wrapperFor({ POST }),
      });

      await act(async () => {
        await expect(result.current.mutateAsync(body)).rejects.toThrow(
          EVENT_CREATE_UNCONFIRMED,
        );
      });
    },
  );
});

describe("useDeleteEvent", () => {
  const days = 86_400_000;
  const meeting = (id: string, inDays: number, parent: string | null) => ({
    id,
    start_time: new Date(Date.now() + inDays * days).toISOString(),
    end_time: new Date(Date.now() + inDays * days + 3_600_000).toISOString(),
    parent_event_id: parent,
  });
  const LISTED = [
    meeting("past", -7, "head"),
    meeting("head", -14, null),
    meeting("next", 1, "head"),
    meeting("later", 8, "head"),
    meeting("other", 1, null),
  ];
  const removes = async (target: {
    id: string;
    scope?: "instance" | "series";
  }) => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(eventsQueryKey("chapter-1"), LISTED);
    const DELETE = vi.fn().mockResolvedValue({ data: {}, error: undefined });
    const { result } = renderHook(() => useDeleteEvent(), {
      wrapper: createHookWrapper({
        client: { DELETE },
        queryClient,
        chapterId: "chapter-1",
      }),
    });
    let gone: string[] = [];
    await act(async () => {
      gone = await result.current.mutateAsync(target);
    });
    return gone;
  };

  it("says which events went: the one, or every meeting of its series still to come", async () => {
    expect(await removes({ id: "next", scope: "instance" })).toEqual(["next"]);
    expect(await removes({ id: "later", scope: "series" })).toEqual([
      "next",
      "later",
    ]);
  });
});

describe("a change to an event that is gone", () => {
  it.each([
    [
      "save",
      () => {
        const { mutateAsync } = useUpdateEvent();
        return () => mutateAsync({ id: "e1", body: { name: "Formal" } });
      },
    ],
    [
      "delete",
      () => {
        const { mutateAsync } = useDeleteEvent();
        return () => mutateAsync({ id: "e1" });
      },
    ],
  ])("reads it again when its %s is refused", async (_what, useChange) => {
    let gone = false;
    const refuse = async () => ({
      data: undefined,
      error: { statusCode: 500 },
    });
    const client = {
      GET: async () =>
        gone
          ? { data: undefined, error: { statusCode: 404 } }
          : { data: { id: "e1", name: "Formal" }, error: undefined },
      PATCH: refuse,
      DELETE: refuse,
    };
    const { result } = renderHook(
      () => ({ read: useEvent("e1"), change: useChange() }),
      {
        wrapper: createHookWrapper({
          client,
          queryClient: new QueryClient({
            defaultOptions: { queries: { retry: false } },
          }),
          chapterId: "chapter-1",
        }),
      },
    );
    await waitFor(() => expect(result.current.read.data).toBeDefined());
    gone = true;
    await act(async () => {
      await result.current.change().catch(() => undefined);
    });
    await waitFor(() => expect(result.current.read.isError).toBe(true));
  });
});
