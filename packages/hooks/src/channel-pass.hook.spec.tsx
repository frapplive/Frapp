/**
 * `useChannelPass`, the one Send web and the phone share for a forward and
 * for minutes waiting above a composer (#6524, #7285): which request each
 * makes, the idempotency key it is made under, and the row joining the
 * conversation's timeline as it lands.
 */
import { act, renderHook } from "@testing-library/react";
import type { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { emptyCache } from "@repo/chat-core/cache";
import { chatMessagesKey, type ChannelCache } from "@repo/chat-core/types";
import { useChannelPass } from "./channel-pass";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const FORWARD = "/v1/channels/messages/{messageId}/forward";
const MINUTES = "/v1/meetings/{id}/send";

const row = (id: string) => ({
  id,
  channel_id: "c1",
  sender_id: "u1",
  content: "fyi",
  created_at: "2026-12-10T12:00:00Z",
});

type Post = (
  path: string,
  init: { body: { client_message_id: string } },
) => Promise<unknown>;

describe("useChannelPass (#6524, #7285)", () => {
  let queryClient: QueryClient;
  let post: ReturnType<typeof vi.fn<Post>>;

  beforeEach(() => {
    queryClient = createTestQueryClient();
    post = vi.fn<Post>(async (path) => ({
      data: row(path === MINUTES ? "card-1" : "f1"),
      error: undefined,
      response: { ok: true, status: 201 },
    }));
  });

  const render = () =>
    renderHook(() => useChannelPass("c1"), {
      wrapper: createHookWrapper({ client: { POST: post }, queryClient }),
    }).result;

  const keys = (path: string) =>
    post.mock.calls
      .filter(([called]) => called === path)
      .map(([, init]) => init.body.client_message_id);

  test("a forward posts the forward with its note, picks and a key", async () => {
    const pass = render();
    const pick = { user_id: "u2", label: "Maya Kim" };
    await act(() => pass.current.forward("m1", "@Maya Kim fyi", [pick]));
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(FORWARD, {
      params: { path: { messageId: "m1" } },
      body: {
        channel_id: "c1",
        content: "@Maya Kim fyi",
        mention_picks: [pick],
        client_message_id: expect.any(String),
      },
    });
  });

  test("minutes post the minutes' send, never a forward", async () => {
    const pass = render();
    await act(() => pass.current.sendMinutes("meeting-1", "", []));
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(MINUTES, {
      params: { path: { id: "meeting-1" } },
      body: { channel_id: "c1", client_message_id: expect.any(String) },
    });
  });

  test("the row that lands joins the conversation's timeline, and is what the send answers", async () => {
    queryClient.setQueryData<ChannelCache>(chatMessagesKey("c1"), emptyCache());
    const pass = render();
    let landed: unknown;
    await act(async () => {
      landed = await pass.current.forward("m1", "fyi", []);
    });
    expect(landed).toMatchObject({ id: "f1" });
    await act(async () => {
      landed = await pass.current.sendMinutes("meeting-1", "", []);
    });
    expect(landed).toMatchObject({ id: "card-1" });
    const cache = queryClient.getQueryData<ChannelCache>(chatMessagesKey("c1"));
    expect(cache?.order).toEqual(expect.arrayContaining(["f1", "card-1"]));
    expect(cache?.byId.f1).toMatchObject({ id: "f1", channel_id: "c1" });
  });

  test("a conversation not loaded yet is left to load as it opens", async () => {
    const pass = render();
    await act(() => pass.current.forward("m1", "fyi", []));
    expect(queryClient.getQueryData(chatMessagesKey("c1"))).toBeUndefined();
  });

  test("Send again after a failure reuses the key; a changed note, or the same after landing, draws a new one", async () => {
    post.mockImplementationOnce(async () => {
      throw new Error("no answer");
    });
    const pass = render();
    await expect(
      act(() => pass.current.forward("m1", "fyi", [])),
    ).rejects.toThrow("no answer");
    await act(() => pass.current.forward("m1", "fyi", []));
    await act(() => pass.current.forward("m1", "fyi", []));
    post.mockImplementationOnce(async () => {
      throw new Error("no answer");
    });
    await expect(
      act(() => pass.current.forward("m1", "fyi", [])),
    ).rejects.toThrow("no answer");
    await act(() => pass.current.forward("m1", "fyi, all", []));
    const [lost, again, landedAgain, lostAgain, changed] = keys(FORWARD);
    expect(again).toBe(lost);
    expect(landedAgain).not.toBe(lost);
    expect(changed).not.toBe(lostAgain);
  });

  test("minutes keep a key of their own, apart from a forward's", async () => {
    post.mockImplementation(async () => {
      throw new Error("no answer");
    });
    const pass = render();
    await expect(
      act(() => pass.current.forward("x", "fyi", [])),
    ).rejects.toThrow();
    await expect(
      act(() => pass.current.sendMinutes("x", "fyi", [])),
    ).rejects.toThrow();
    await expect(
      act(() => pass.current.sendMinutes("x", "fyi", [])),
    ).rejects.toThrow();
    const [forwardKey] = keys(FORWARD);
    const [minutesKey, minutesAgain] = keys(MINUTES);
    expect(minutesAgain).toBe(minutesKey);
    expect(minutesKey).not.toBe(forwardKey);
  });
});
