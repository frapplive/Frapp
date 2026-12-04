import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createHookWrapper } from "./test-utils";
import {
  useGifFavorites,
  useMessageGifFavorite,
  useToggleGifFavorite,
  useToggleMessageGifFavorite,
  type GifResult,
  type MessageGifRef,
} from "./use-gifs";

const gif = (id: string): GifResult => ({
  id,
  title: id,
  preview: {
    url: `https://static.klipy.com/${id}.webp`,
    width: 200,
    height: 150,
  },
  full: { url: `https://static.klipy.com/${id}.gif`, width: 200, height: 150 },
  token: `token-${id}`,
});

const ok = (data?: unknown) => ({
  data,
  response: { ok: true, status: data === undefined ? 204 : 200 },
});
const refused = {
  error: {
    message: "You can keep up to 200 favorite GIFs. Remove one to add another.",
  },
  response: { ok: false, status: 400 },
};

function useBoth() {
  return { favorites: useGifFavorites(), toggle: useToggleGifFavorite() };
}

describe("GIF favorites (#5772)", () => {
  it("turns the star at once, before the server answers", async () => {
    let answer!: (value: unknown) => void;
    const client = {
      GET: vi.fn().mockResolvedValue(ok({ results: [gif("wave")] })),
      POST: vi.fn(() => new Promise((resolve) => (answer = resolve))),
    };
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });
    const { result } = renderHook(useBoth, { wrapper });
    await waitFor(() =>
      expect(result.current.favorites.isStarred("wave")).toBe(true),
    );

    act(() =>
      result.current.toggle.mutate({ gif: gif("dance"), starred: true }),
    );

    await waitFor(() =>
      expect(result.current.favorites.isStarred("dance")).toBe(true),
    );
    expect(result.current.favorites.favorites.map((g) => g.id)).toEqual([
      "dance",
      "wave",
    ]);
    await act(async () => answer(ok()));
  });

  it("turns the star back with the server's reason when it refuses", async () => {
    const client = {
      GET: vi.fn().mockResolvedValue(ok({ results: [gif("wave")] })),
      POST: vi.fn().mockResolvedValue(refused),
    };
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });
    const { result } = renderHook(useBoth, { wrapper });
    await waitFor(() =>
      expect(result.current.favorites.isStarred("wave")).toBe(true),
    );

    const onError = vi.fn();
    act(() =>
      result.current.toggle.mutate(
        { gif: gif("dance"), starred: true },
        { onError },
      ),
    );

    await waitFor(() => expect(onError).toHaveBeenCalled());
    expect(onError.mock.calls[0]![0].message).toMatch(
      /up to 200 favorite GIFs/,
    );
    expect(result.current.favorites.isStarred("dance")).toBe(false);
    expect(result.current.favorites.isStarred("wave")).toBe(true);
  });

  it("sends a quick star then unstar in that order", async () => {
    const calls: string[] = [];
    let answerPost!: (value: unknown) => void;
    const client = {
      GET: vi.fn().mockResolvedValue(ok({ results: [] })),
      POST: vi.fn(() => {
        calls.push("star");
        return new Promise((resolve) => (answerPost = resolve));
      }),
      DELETE: vi.fn(() => {
        calls.push("unstar");
        return Promise.resolve(ok());
      }),
    };
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });
    const { result } = renderHook(useBoth, { wrapper });
    await waitFor(() => expect(client.GET).toHaveBeenCalled());

    act(() =>
      result.current.toggle.mutate({ gif: gif("dance"), starred: true }),
    );
    act(() =>
      result.current.toggle.mutate({ gif: gif("dance"), starred: false }),
    );
    await waitFor(() => expect(calls).toEqual(["star"]));

    await act(async () => answerPost(ok()));
    await waitFor(() => expect(calls).toEqual(["star", "unstar"]));
  });
});

describe("GIF favorites from a chat message", () => {
  const posted: MessageGifRef = {
    provider: "klipy",
    id: "dance",
    title: "Happy dance",
    url: "https://static.klipy.com/dance.gif",
    width: 498,
    height: 280,
  };
  function useFromMessage() {
    return {
      favorites: useGifFavorites(),
      toggle: useToggleMessageGifFavorite(),
    };
  }

  it("stars by the message, and shows it starred at once", async () => {
    let answer!: (value: unknown) => void;
    const client = {
      GET: vi.fn().mockResolvedValue(ok({ results: [gif("wave")] })),
      POST: vi.fn(() => new Promise((resolve) => (answer = resolve))),
    };
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });
    const { result } = renderHook(useFromMessage, { wrapper });
    await waitFor(() =>
      expect(result.current.favorites.isStarred("wave")).toBe(true),
    );

    act(() =>
      result.current.toggle.mutate({
        messageId: "m1",
        gif: posted,
        starred: true,
      }),
    );

    await waitFor(() =>
      expect(result.current.favorites.isStarred("dance")).toBe(true),
    );
    expect(client.POST).toHaveBeenCalledWith(
      "/v1/gifs/favorites/messages/{messageId}",
      { params: { path: { messageId: "m1" } } },
    );
    await act(async () => answer(ok()));
  });

  it("unstars by the GIF, and puts it back with the reason on a refusal", async () => {
    const client = {
      GET: vi.fn().mockResolvedValue(ok({ results: [gif("dance")] })),
      DELETE: vi.fn().mockResolvedValue(refused),
    };
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });
    const { result } = renderHook(useFromMessage, { wrapper });
    await waitFor(() =>
      expect(result.current.favorites.isStarred("dance")).toBe(true),
    );

    const onError = vi.fn();
    act(() =>
      result.current.toggle.mutate(
        { messageId: "m1", gif: posted, starred: false },
        { onError },
      ),
    );

    await waitFor(() => expect(onError).toHaveBeenCalled());
    expect(client.DELETE).toHaveBeenCalledWith("/v1/gifs/favorites/{gifId}", {
      params: { path: { gifId: "dance" } },
    });
    expect(result.current.favorites.isStarred("dance")).toBe(true);
  });

  it("keeps the unsigned row out of what a picker sends, and refetches it signed", async () => {
    let answer!: (value: unknown) => void;
    const client = {
      GET: vi
        .fn()
        .mockResolvedValueOnce(ok({ results: [gif("wave")] }))
        .mockResolvedValue(ok({ results: [gif("dance"), gif("wave")] })),
      POST: vi.fn(() => new Promise((resolve) => (answer = resolve))),
    };
    const wrapper = createHookWrapper({ client, chapterId: "chapter-1" });
    const { result } = renderHook(useFromMessage, { wrapper });
    await waitFor(() =>
      expect(result.current.favorites.isStarred("wave")).toBe(true),
    );
    act(() =>
      result.current.toggle.mutate({
        messageId: "m1",
        gif: posted,
        starred: true,
      }),
    );
    await waitFor(() =>
      expect(result.current.favorites.isStarred("dance")).toBe(true),
    );
    expect(result.current.favorites.favorites.map((g) => g.id)).toEqual([
      "wave",
    ]);
    await act(async () => answer(ok()));
    await waitFor(() =>
      expect(result.current.favorites.favorites.map((g) => g.id)).toEqual([
        "dance",
        "wave",
      ]),
    );
  });
});

describe("useMessageGifFavorite", () => {
  const posted: MessageGifRef = {
    provider: "klipy",
    id: "dance",
    title: "Happy dance",
    url: "https://static.klipy.com/dance.gif",
    width: 498,
    height: 280,
  };
  const availability = ok({ available: true, provider: "KLIPY" });
  function clientWith(favorites: GifResult[], post: unknown = ok()) {
    return {
      GET: vi.fn((path: string) =>
        Promise.resolve(
          path === "/v1/gifs/availability"
            ? availability
            : ok({ results: favorites }),
        ),
      ),
      POST: vi.fn().mockResolvedValue(post),
    };
  }

  it("shows Remove for a favorite, and hides for another provider's GIF", async () => {
    const wrapper = createHookWrapper({
      client: clientWith([gif("dance")]),
      chapterId: "chapter-1",
    });
    const { result } = renderHook(
      () => ({
        own: useMessageGifFavorite("m1", posted, vi.fn()),
        other: useMessageGifFavorite(
          "m2",
          { ...posted, provider: "tenor" },
          vi.fn(),
        ),
      }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.own.starred).toBe(true));
    expect(result.current.own.visible).toBe(true);
    expect(result.current.other.visible).toBe(false);
  });

  it("reports a refusal even after the control that starred it unmounted", async () => {
    const onError = vi.fn();
    const wrapper = createHookWrapper({
      client: clientWith([], refused),
      chapterId: "chapter-1",
    });
    const { result, unmount } = renderHook(
      () => useMessageGifFavorite("m1", posted, onError),
      { wrapper },
    );
    await waitFor(() => expect(result.current.visible).toBe(true));
    act(() => result.current.toggle());
    unmount();
    await waitFor(() => expect(onError).toHaveBeenCalled());
    expect(onError.mock.calls[0]![0].message).toMatch(/up to 200/);
    expect(onError.mock.calls[0]![1]).toBe(true);
  });
});
