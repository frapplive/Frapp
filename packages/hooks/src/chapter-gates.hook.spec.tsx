/** @vitest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  paidWriteHold,
  useChatOnly,
  useMeetingsOn,
  useReadOnlyNotice,
} from "./chapter-gates";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

function meetingsOnWith(chapter: unknown | Promise<never>) {
  const get = vi.fn(() =>
    chapter instanceof Promise ? chapter : Promise.resolve({ data: chapter }),
  );
  return renderHook(() => useMeetingsOn(), {
    wrapper: createHookWrapper({ client: { GET: get }, chapterId: "c-1" }),
  });
}

/** One gate for web and the phone (`spec/behavior/meetings.md`). */
describe("useMeetingsOn", () => {
  it("is false until the chapter has been read", () => {
    const { result } = meetingsOnWith(new Promise<never>(() => {}));
    expect(result.current).toBe(false);
  });

  it("is on for a chapter that never switched meetings off", async () => {
    const { result } = meetingsOnWith({ id: "c-1", enabled_modules: {} });
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("stays false for a chapter with meetings switched off", async () => {
    const queryClient = createTestQueryClient();
    const { result } = renderHook(() => useMeetingsOn(), {
      wrapper: createHookWrapper({
        client: {
          GET: () =>
            Promise.resolve({
              data: { id: "c-1", enabled_modules: { meetings: false } },
            }),
        },
        queryClient,
        chapterId: "c-1",
      }),
    });
    // The chapter has been read, so this is the switch, not the wait.
    await waitFor(() =>
      expect(queryClient.getQueryCache().getAll()[0]?.state.status).toBe(
        "success",
      ),
    );
    expect(result.current).toBe(false);
  });
});

/** A chapter that isn't paying keeps chat, and the rest is read only (#8877). */
describe("a chat only chapter", () => {
  const read = (data: unknown) => ({
    data,
    isPending: false,
    fetchStatus: "idle" as const,
  });

  it("holds a change outside chat as Read only, ahead of the connection", () => {
    expect(paidWriteHold(read({ chat_only: true }), false)).toEqual({
      hold: "Read only",
      loading: false,
      chatOnly: true,
    });
    expect(paidWriteHold(read({ chat_only: true }), true).hold).toBe(
      "Read only",
    );
  });

  it("holds nothing for a chapter that pays, one behind on its card, or one not read yet", () => {
    for (const data of [
      { chat_only: false },
      { chat_only: false, subscription_status: "past_due" },
      undefined,
    ]) {
      expect(paidWriteHold(read(data), false)).toMatchObject({
        hold: null,
        chatOnly: false,
      });
    }
    expect(paidWriteHold(read({ chat_only: false }), true).hold).not.toBeNull();
  });

  const pageOf = (chapter: object) =>
    renderHook(() => ({ only: useChatOnly(), notice: useReadOnlyNotice() }), {
      wrapper: createHookWrapper({
        client: { GET: () => Promise.resolve({ data: chapter }) },
        chapterId: "c-1",
      }),
    });

  it("says whose plan ended and when, at the top of its pages", async () => {
    const { result } = pageOf({
      name: "Northfield",
      chat_only: true,
      chat_only_since: "2025-10-31",
    });
    await waitFor(() =>
      expect(result.current).toEqual({
        only: true,
        notice: {
          title: "Read only",
          meta: "Northfield's plan ended October 31, 2025",
        },
      }),
    );
  });

  it("says when a chapter on its summer off is back", async () => {
    const { result } = pageOf({
      name: "Northfield",
      chat_only: true,
      chat_only_since: "2020-05-31",
      chat_only_until: "2020-08-01",
    });
    await waitFor(() =>
      expect(result.current.notice?.meta).toBe(
        "Summer off, back August 1, 2020",
      ),
    );
  });

  it("has no day for a chapter that never had a plan", async () => {
    const { result } = pageOf({ name: "Northfield", chat_only: true });
    await waitFor(() =>
      expect(result.current.notice?.meta).toBe("Northfield has no plan"),
    );
  });
});
