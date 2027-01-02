import { AppState, type AppStateStatus } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NetworkState } from "@repo/chat-core/adapters";
import { chatUploader, resetChatUploadersForTests } from "./chat-links";

const ONLINE: NetworkState = {
  isOffline: () => false,
  subscribe: () => () => undefined,
};

type Request = {
  id: string;
  body: { files: { filename: string }[]; for_thread?: boolean };
  signal?: AbortSignal;
};

const ticketsFor = (files: { filename: string }[]) => ({
  tickets: files.map(({ filename }) => ({ storage_path: `p/${filename}` })),
});

const file = (filename: string) => ({
  filename,
  content_type: "image/jpeg",
  size_bytes: 1,
});

beforeEach(() => {
  vi.useFakeTimers();
  resetChatUploadersForTests();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a conversation's uploader (#9544)", () => {
  it("asks once for photos that came different ways, 800 ms after the last", async () => {
    const requestUrls = vi.fn(async ({ body }: Request) =>
      ticketsFor(body.files),
    );
    const library = chatUploader("ch1", false, requestUrls, ONLINE);
    const camera = chatUploader("ch1", false, requestUrls, ONLINE);
    expect(camera).toBe(library);

    const first = library.mint(file("a.jpg"));
    await vi.advanceTimersByTimeAsync(500);
    const second = camera.mint(file("b.jpg"));
    await vi.advanceTimersByTimeAsync(799);
    expect(requestUrls).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    await expect(first).resolves.toEqual({ storage_path: "p/a.jpg" });
    await expect(second).resolves.toEqual({ storage_path: "p/b.jpg" });
    expect(requestUrls).toHaveBeenCalledTimes(1);
    expect(requestUrls.mock.calls[0]![0]).toMatchObject({
      id: "ch1",
      body: { files: [file("a.jpg"), file("b.jpg")] },
    });
  });

  it("asks apart for a thread's replies and for another conversation", async () => {
    const requestUrls = vi.fn(async ({ body }: Request) =>
      ticketsFor(body.files),
    );
    void chatUploader("ch1", false, requestUrls, ONLINE).mint(file("a.jpg"));
    void chatUploader("ch1", true, requestUrls, ONLINE).mint(file("b.jpg"));
    void chatUploader("ch2", false, requestUrls, ONLINE).mint(file("c.jpg"));

    await vi.advanceTimersByTimeAsync(800);

    expect(
      requestUrls.mock.calls.map(([{ id, body }]) => [
        id,
        body.for_thread === true,
        body.files.map(({ filename }) => filename),
      ]),
    ).toEqual([
      ["ch1", false, ["a.jpg"]],
      ["ch1", true, ["b.jpg"]],
      ["ch2", false, ["c.jpg"]],
    ]);
  });

  it("waits for a signal before it asks", async () => {
    let offline = true;
    const heard = new Set<(online: boolean) => void>();
    const net: NetworkState = {
      isOffline: () => offline,
      subscribe: (listener) => {
        heard.add(listener);
        return () => heard.delete(listener);
      },
    };
    const requestUrls = vi.fn(async ({ body }: Request) =>
      ticketsFor(body.files),
    );
    const link = chatUploader("ch1", false, requestUrls, net).mint(
      file("a.jpg"),
    );

    await vi.advanceTimersByTimeAsync(5000);
    expect(requestUrls).not.toHaveBeenCalled();

    offline = false;
    for (const listener of heard) listener(true);
    await expect(link).resolves.toEqual({ storage_path: "p/a.jpg" });
  });

  it("asks once for everything picked with no signal, when it is back", async () => {
    let offline = true;
    const heard = new Set<(online: boolean) => void>();
    const net: NetworkState = {
      isOffline: () => offline,
      subscribe: (listener) => {
        heard.add(listener);
        return () => heard.delete(listener);
      },
    };
    const requestUrls = vi.fn(async ({ body }: Request) =>
      ticketsFor(body.files),
    );
    const uploader = chatUploader("ch1", false, requestUrls, net);
    const picked: Promise<unknown>[] = [];
    for (const name of ["a.jpg", "b.jpg", "c.jpg"]) {
      picked.push(uploader.mint(file(name)));
      await vi.advanceTimersByTimeAsync(20_000);
    }

    offline = false;
    for (const listener of [...heard]) listener(true);
    await Promise.all(picked);
    expect(requestUrls).toHaveBeenCalledTimes(1);
  });

  it("keeps every conversation's requests to one pace, and a request that waits takes what came after", async () => {
    const requestUrls = vi.fn(async ({ body }: Request) =>
      ticketsFor(body.files),
    );
    const mint = (channelId: string, name: string) =>
      chatUploader(channelId, false, requestUrls, ONLINE).mint(file(name));
    for (const channelId of ["ch1", "ch2", "ch3", "ch4"]) {
      void mint(channelId, "first.jpg");
      await vi.advanceTimersByTimeAsync(800);
    }
    expect(requestUrls).toHaveBeenCalledTimes(4);

    const fifth = mint("ch1", "a.jpg");
    await vi.advanceTimersByTimeAsync(2000);
    const sixth = mint("ch1", "b.jpg");
    await vi.advanceTimersByTimeAsync(2000);
    expect(requestUrls).toHaveBeenCalledTimes(4);

    await vi.advanceTimersByTimeAsync(8000);
    await Promise.all([fifth, sixth]);
    expect(requestUrls).toHaveBeenCalledTimes(5);
    expect(
      requestUrls.mock.calls[4]![0].body.files.map(({ filename }) => filename),
    ).toEqual(["a.jpg", "b.jpg"]);
  });

  it("asks again when leaving the app cut the request off", async () => {
    const requestUrls = vi
      .fn()
      .mockImplementationOnce(async () => {
        const moved = vi
          .mocked(AppState.addEventListener)
          .mock.calls.map(([, listener]) => listener) as ((
          next: AppStateStatus,
        ) => void)[];
        for (const listener of moved) listener("background");
        for (const listener of moved) listener("active");
        throw new TypeError("Network request failed");
      })
      .mockImplementation(async ({ body }: Request) => ticketsFor(body.files));
    const link = chatUploader("ch1", false, requestUrls, ONLINE).mint(
      file("a.jpg"),
    );

    await vi.advanceTimersByTimeAsync(800);

    await expect(link).resolves.toEqual({ storage_path: "p/a.jpg" });
    expect(requestUrls).toHaveBeenCalledTimes(2);
  });

  it("makes photos ready one at a time, and goes on after one that failed", async () => {
    const uploader = chatUploader("ch1", false, vi.fn(), ONLINE);
    const order: string[] = [];
    let endFirst = () => {};
    const first = uploader.inTurn(
      () =>
        new Promise<void>((_, reject) => {
          order.push("first starts");
          endFirst = () => reject(new Error("unreadable"));
        }),
    );
    const second = uploader.inTurn(async () => {
      order.push("second starts");
      return 2;
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(order).toEqual(["first starts"]);

    endFirst();
    await expect(first).rejects.toThrow("unreadable");
    await expect(second).resolves.toBe(2);
    expect(order).toEqual(["first starts", "second starts"]);
  });
});
