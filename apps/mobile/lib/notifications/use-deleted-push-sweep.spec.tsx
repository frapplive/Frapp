/** @vitest-environment jsdom */
/**
 * #5154: a message deleted while the app was closed leaves the tray when the
 * phone comes forward. The pass (`sweepDeletedPushes`) and the runtime that
 * fires it are both run here; the tray, the API client and AppState are held.
 */
import { renderHook } from "@testing-library/react";
import { MAX_DELETED_MESSAGE_IDS_PER_REQUEST } from "@repo/validation";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const presentedChatPushes = vi.hoisted(() =>
  vi.fn(
    async (): Promise<{ messageId: string; chapterId: string | null }[]> => [],
  ),
);
const dismissDeletedMessagePushes = vi.hoisted(() =>
  vi.fn<(ids: ReadonlySet<string>) => Promise<void>>(async () => {}),
);
vi.mock("./push", () => ({
  presentedChatPushes,
  dismissDeletedMessagePushes,
}));

const post = vi.hoisted(() => vi.fn());
// One client for every render, as the app's is.
const client = vi.hoisted(() => ({ POST: post }));
vi.mock("@repo/hooks", () => ({ useFrappClient: () => client }));

const session = vi.hoisted(() => ({
  value: {
    status: "authenticated" as string,
    userId: "auth-1" as string | null,
    chapterId: "chapter-a" as string | null,
    isChapterResolving: false,
  },
}));
vi.mock("@/lib/auth-session", () => ({
  useAuthSession: () => session.value,
}));

const appState = vi.hoisted(() => ({
  currentState: "active" as string,
  listeners: new Set<(state: string) => void>(),
}));
vi.mock("react-native", () => ({
  AppState: {
    get currentState() {
      return appState.currentState;
    },
    addEventListener: (_: string, listener: (state: string) => void) => {
      appState.listeners.add(listener);
      return { remove: () => appState.listeners.delete(listener) };
    },
  },
}));

import {
  sweepDeletedPushes,
  useDeletedPushSweepRuntime,
} from "./use-deleted-push-sweep";

const uuid = (n: number) =>
  `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12, "0")}`;
const M1 = uuid(1);
const M2 = uuid(2);
const M3 = uuid(3);

function moveTo(state: string) {
  appState.currentState = state;
  for (const listener of [...appState.listeners]) listener(state);
}

async function settled() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  presentedChatPushes.mockReset();
  presentedChatPushes.mockResolvedValue([]);
  dismissDeletedMessagePushes.mockClear();
  post.mockReset();
  appState.currentState = "active";
  appState.listeners.clear();
  session.value = {
    status: "authenticated",
    userId: "auth-1",
    chapterId: "chapter-a",
    isChapterResolving: false,
  };
});

afterEach(() => {
  appState.listeners.clear();
});

describe("sweepDeletedPushes (#5154)", () => {
  test("an empty tray asks the server nothing", async () => {
    const ask = vi.fn(async () => []);

    await sweepDeletedPushes(ask);

    expect(ask).not.toHaveBeenCalled();
  });

  test("asks per push chapter, skips ids the route would refuse, dismisses what came back", async () => {
    presentedChatPushes.mockResolvedValue([
      { messageId: M1, chapterId: "chapter-a" },
      { messageId: M2, chapterId: "chapter-b" },
      { messageId: "not-a-uuid", chapterId: "chapter-a" },
      { messageId: M3, chapterId: null },
    ]);
    const ask = vi.fn(async (ids: string[]) => ids.filter((id) => id !== M1));

    await sweepDeletedPushes(ask);

    expect(ask.mock.calls).toEqual([
      [[M1], "chapter-a"],
      [[M2], "chapter-b"],
      [[M3], null],
    ]);
    expect(dismissDeletedMessagePushes).toHaveBeenCalledTimes(1);
    expect(dismissDeletedMessagePushes).toHaveBeenCalledWith(new Set([M2, M3]));
  });

  test("asks in chunks the route accepts, and a failed chunk leaves its pushes", async () => {
    const extra = 5;
    presentedChatPushes.mockResolvedValue(
      Array.from(
        { length: MAX_DELETED_MESSAGE_IDS_PER_REQUEST + extra },
        (_, i) => ({ messageId: uuid(i), chapterId: "chapter-a" }),
      ),
    );
    const last = uuid(MAX_DELETED_MESSAGE_IDS_PER_REQUEST);
    const ask = vi
      .fn<(chunk: string[], chapterId: string | null) => Promise<string[]>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce([last]);

    await sweepDeletedPushes(ask);

    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[0]![0]).toHaveLength(
      MAX_DELETED_MESSAGE_IDS_PER_REQUEST,
    );
    expect(ask.mock.calls[1]![0]).toHaveLength(extra);
    expect(dismissDeletedMessagePushes).toHaveBeenCalledWith(new Set([last]));
  });

  test("a chapter that refuses this account is asked once about a push, and again for a newer one (#9215)", async () => {
    presentedChatPushes.mockResolvedValue([
      { messageId: M1, chapterId: "chapter-left" },
      { messageId: M2, chapterId: "chapter-b" },
    ]);
    const ask = vi.fn(async (ids: string[], chapterId: string | null) => {
      if (chapterId === "chapter-left") {
        throw { code: "chapter.context.invalid", statusCode: 403 };
      }
      return ids;
    });
    const refused = new Set<string>();

    await sweepDeletedPushes(ask, undefined, refused);
    await sweepDeletedPushes(ask, undefined, refused);

    expect(ask.mock.calls).toEqual([
      [[M1], "chapter-left"],
      [[M2], "chapter-b"],
      [[M2], "chapter-b"],
    ]);
    expect(dismissDeletedMessagePushes).toHaveBeenLastCalledWith(new Set([M2]));

    ask.mockClear();
    presentedChatPushes.mockResolvedValue([
      { messageId: M1, chapterId: "chapter-left" },
      { messageId: M3, chapterId: "chapter-left" },
    ]);
    await sweepDeletedPushes(ask, undefined, refused);
    expect(ask.mock.calls).toEqual([[[M3], "chapter-left"]]);
  });

  test("a sweep cancelled while it waits dismisses nothing", async () => {
    presentedChatPushes.mockResolvedValue([{ messageId: M1, chapterId: null }]);
    let cancelled = false;
    const ask = vi.fn(async () => {
      cancelled = true;
      return [M1];
    });

    await sweepDeletedPushes(ask, () => cancelled);

    expect(dismissDeletedMessagePushes).not.toHaveBeenCalled();
  });
});

describe("useDeletedPushSweepRuntime (#5154)", () => {
  test("sweeps at launch, sending each push's chapter, and dismisses only the server's answer", async () => {
    presentedChatPushes.mockResolvedValue([
      { messageId: M1, chapterId: "chapter-b" },
      { messageId: M2, chapterId: null },
    ]);
    post.mockImplementation(
      async (_path: string, init: { body: { message_ids: string[] } }) => ({
        data: {
          deleted_ids: init.body.message_ids.filter((id) => id === M1),
        },
      }),
    );

    renderHook(() => useDeletedPushSweepRuntime());
    await settled();

    expect(post).toHaveBeenCalledWith("/v1/channels/messages/deleted", {
      body: { message_ids: [M1] },
      headers: { "x-chapter-id": "chapter-b" },
    });
    expect(post).toHaveBeenCalledWith("/v1/channels/messages/deleted", {
      body: { message_ids: [M2] },
    });
    expect(dismissDeletedMessagePushes).toHaveBeenCalledWith(new Set([M1]));
  });

  test("sweeps again on a return from the background, not from inactive", async () => {
    post.mockResolvedValue({ data: { deleted_ids: [] } });
    renderHook(() => useDeletedPushSweepRuntime());
    await settled();
    expect(presentedChatPushes).toHaveBeenCalledTimes(1);

    moveTo("inactive");
    moveTo("active");
    await settled();
    expect(presentedChatPushes).toHaveBeenCalledTimes(1);

    moveTo("background");
    moveTo("active");
    await settled();
    expect(presentedChatPushes).toHaveBeenCalledTimes(2);
  });

  test("a refused chapter waits for another account or chapter; a failed ask doesn't (#9215)", async () => {
    presentedChatPushes.mockResolvedValue([
      { messageId: M1, chapterId: "chapter-b" },
    ]);
    const comeBack = async () => {
      moveTo("background");
      moveTo("active");
      await settled();
    };
    post.mockResolvedValue({ error: { message: "no" } });
    const { rerender } = renderHook(() => useDeletedPushSweepRuntime());
    await settled();
    post.mockResolvedValue({
      error: { code: "chapter.context.invalid", statusCode: 403 },
    });
    await comeBack();
    expect(post).toHaveBeenCalledTimes(2);

    await comeBack();
    expect(post).toHaveBeenCalledTimes(2);

    session.value = { ...session.value, userId: "auth-2" };
    rerender();
    await settled();
    expect(post).toHaveBeenCalledTimes(3);
  });

  test("a failed request dismisses nothing", async () => {
    presentedChatPushes.mockResolvedValue([{ messageId: M1, chapterId: null }]);
    post.mockResolvedValue({ error: { message: "no" } });

    renderHook(() => useDeletedPushSweepRuntime());
    await settled();

    expect(dismissDeletedMessagePushes).toHaveBeenCalledWith(new Set());
  });

  test("waits for a signed-in member with a settled chapter", async () => {
    session.value = { ...session.value, isChapterResolving: true };
    const { rerender } = renderHook(() => useDeletedPushSweepRuntime());
    await settled();
    expect(presentedChatPushes).not.toHaveBeenCalled();

    session.value = { ...session.value, isChapterResolving: false };
    rerender();
    await settled();
    expect(presentedChatPushes).toHaveBeenCalledTimes(1);
  });

  test("stops listening once unmounted", async () => {
    const { unmount } = renderHook(() => useDeletedPushSweepRuntime());
    await settled();
    unmount();
    expect(appState.listeners.size).toBe(0);
  });
});
