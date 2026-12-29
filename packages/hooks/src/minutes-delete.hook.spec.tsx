/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Notice } from "./use-failure-line";

const refusal = (status: number, code: string) => ({
  statusCode: status,
  code,
  message: "The API's own sentence",
});

/** The minutes the server holds, what it was asked, and what it refuses. */
const server = vi.hoisted(() => ({
  held: ["m1", "m2"],
  deleted: [] as string[],
  asked: [] as string[],
  refuse: null as unknown,
  /** Lists answer only once this settles: a slow connection. */
  slow: null as Promise<void> | null,
}));
vi.mock("./use-frapp-client", () => {
  type Asked = { params?: { path?: { id?: string } } };
  const ask = (method: string) => async (path: string, asked?: Asked) => {
    const id = asked?.params?.path?.id;
    server.asked.push(`${method} ${id ? path.replace("{id}", id) : path}`);
    if (method !== "GET" && server.refuse) return { error: server.refuse };
    if (method === "DELETE") {
      server.held = server.held.filter((row) => row !== id);
      server.deleted.push(id!);
      return {};
    }
    if (method === "POST") {
      server.held = [...server.deleted, ...server.held];
      return {};
    }
    if (!id) {
      await server.slow;
      return { data: server.held.map((row) => ({ id: row, event_id: "e1" })) };
    }
    return server.held.includes(id)
      ? { data: { id } }
      : { error: { statusCode: 404, message: "Not found" } };
  };
  return {
    useFrappClient: () => ({
      GET: ask("GET"),
      DELETE: ask("DELETE"),
      POST: ask("POST"),
    }),
    useActiveChapterId: () => "chapter-1",
  };
});
vi.mock("./chapter-gates", () => ({
  useChatOnly: () => false,
  useMeetingsOn: () => true,
}));

const { useDeleteMeeting, useMeeting, useMeetings, useRestoreMeeting } =
  await import("./use-meetings");
const { deleteMinutes, useMinutesMenuModel } =
  await import("./minutes-menu-model");

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
/** The page: its event's list, and the minutes themselves, open. */
const openPage = async () => {
  const page = renderHook(
    () => ({
      rows: useMeetings({ eventId: "e1" }).data?.map((row) => row.id),
      minutes: useMeeting("m1"),
    }),
    { wrapper },
  );
  await waitFor(() => expect(page.result.current.minutes.data).toBeTruthy());
  await waitFor(() => expect(page.result.current.rows).toEqual(["m1", "m2"]));
  server.asked = [];
  return page;
};
/** The question, which goes away with its page or once it is answered. */
const openQuestion = () =>
  renderHook(
    () => ({ remove: useDeleteMeeting(), restore: useRestoreMeeting() }),
    { wrapper },
  );
const undoOf = (notice?: Notice) => notice!.action!.onAction;

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  Object.assign(server, {
    held: ["m1", "m2"],
    deleted: [],
    asked: [],
    refuse: null,
    slow: null,
  });
});
afterEach(cleanup);

describe("deleting minutes, and Undo (Paul, 2026-12-29)", () => {
  it("says so with an Undo at once, on a slow connection too, and never asks for the deleted minutes again", async () => {
    const page = await openPage();
    const question = openQuestion();
    let answer = () => {};
    server.slow = new Promise((resolve) => {
      answer = resolve;
    });
    const said: Notice[] = [];
    const onDeleted = vi.fn();
    await act(() =>
      deleteMinutes(
        question.result.current,
        { id: "m1" },
        { tell: (notice) => said.push(notice), onDeleted },
      ),
    );
    // The lists haven't answered yet, and the row is off them already.
    expect(said).toMatchObject([
      { line: "Minutes deleted", long: true, action: { label: "Undo" } },
    ]);
    expect(onDeleted).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(page.result.current.rows).toEqual(["m2"]));
    await act(async () => answer());
    expect(server.asked).toContain("DELETE /v1/meetings/m1");
    expect(server.asked).not.toContain("GET /v1/meetings/m1");
    expect(page.result.current.minutes.isError).toBe(false);
  });

  it("brings them back from an Undo pressed after the question has gone", async () => {
    const page = await openPage();
    const question = openQuestion();
    const said: Notice[] = [];
    await act(() =>
      deleteMinutes(
        question.result.current,
        { id: "m1" },
        { tell: (notice) => said.push(notice), onDeleted: vi.fn() },
      ),
    );
    question.unmount();
    await act(async () => undoOf(said[0])());
    await waitFor(() => expect(said.at(-1)?.line).toBe("Minutes are back"));
    expect(server.asked).toContain("POST /v1/meetings/m1/restore");
    await waitFor(() => expect(page.result.current.rows).toEqual(["m1", "m2"]));
  });

  it("says why an Undo couldn't, with Try again only where that can help", async () => {
    await openPage();
    const question = openQuestion();
    const said: Notice[] = [];
    await act(() =>
      deleteMinutes(
        question.result.current,
        { id: "m1" },
        { tell: (notice) => said.push(notice), onDeleted: vi.fn() },
      ),
    );
    server.refuse = refusal(409, "meeting.delete_settled");
    await act(async () => undoOf(said[0])());
    await waitFor(() => expect(said).toHaveLength(2));
    expect(said[1]).toEqual({
      line: "Couldn't bring the minutes back. It's too late to undo.",
      failed: true,
      again: undefined,
    });
    server.refuse = refusal(409, "meeting.already_started");
    await act(async () => undoOf(said[0])());
    await waitFor(() => expect(said).toHaveLength(3));
    expect(said[2]).toEqual({
      line: "Couldn't bring the minutes back. This meeting already has minutes.",
      failed: true,
      again: undefined,
    });
    server.refuse = refusal(503, "service.unavailable");
    await act(async () => undoOf(said[0])());
    await waitFor(() => expect(said).toHaveLength(4));
    server.refuse = null;
    await act(async () => said[3]!.again!());
    await waitFor(() => expect(said.at(-1)?.line).toBe("Minutes are back"));
  });

  it("keeps the question up, and the minutes in their list, when the delete fails", async () => {
    const page = await openPage();
    const question = openQuestion();
    server.refuse = refusal(503, "service.unavailable");
    const said: Notice[] = [];
    const onDeleted = vi.fn();
    const dropTyping = vi.fn();
    const remove = () =>
      act(() =>
        deleteMinutes(
          question.result.current,
          { id: "m1" },
          { tell: (notice) => said.push(notice), dropTyping, onDeleted },
        ),
      );
    await remove();
    expect(said).toMatchObject([{ failed: true }]);
    expect(said[0]!.line).toMatch(/^Couldn't delete the minutes\./);
    expect(onDeleted).not.toHaveBeenCalled();
    expect(page.result.current.rows).toEqual(["m1", "m2"]);
    // Nothing typed is lost to a delete that didn't happen.
    expect(dropTyping).not.toHaveBeenCalled();
    server.refuse = null;
    await remove();
    expect(dropTyping).toHaveBeenCalledTimes(1);
    expect(dropTyping).toHaveBeenCalledBefore(onDeleted);
  });

  it("goes nowhere once the page they were deleted from has been left", () => {
    const onDeleted = vi.fn();
    const page = renderHook(() =>
      useMinutesMenuModel({
        view: "editor",
        canEditEvents: false,
        moves: {} as never,
        make: (key) => key,
        onDeleted,
      }),
    );
    const { deleted } = page.result.current;
    act(() => deleted());
    expect(onDeleted).toHaveBeenCalledTimes(1);
    page.unmount();
    deleted();
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });
});
