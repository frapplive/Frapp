import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  batchLink,
  GATHER_LINKS,
  gatherUploadLinks,
  LINK_PACE,
  pickUploadLinks,
  UPLOAD_LINK_LIFE_MS,
} from "./pick-upload-links";
import { requestPace } from "./request-pace";

describe("batchLink (one file's link out of a batch's)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("is the batch's the first time, and the file's own after that", async () => {
    const own = vi.fn(async (body: string) => `own for ${body}`);
    const link = batchLink(Promise.resolve("batch"), own);
    expect([await link("a"), await link("a")]).toEqual(["batch", "own for a"]);
  });

  it("is the file's own at once when the batch's lapsed before its turn came", async () => {
    vi.useFakeTimers();
    const own = vi.fn(async (body: string) => `own for ${body}`);
    const link = batchLink(Promise.resolve("batch"), own);
    await Promise.resolve();
    vi.advanceTimersByTime(UPLOAD_LINK_LIFE_MS);
    expect(await link("a")).toBe("own for a");
  });
});

describe("pickUploadLinks (one request per pick, #8530)", () => {
  it("sends one request once every file has asked, in file order", async () => {
    const requestAll = vi.fn(async (bodies: string[]) =>
      bodies.map((body) => `ticket for ${body}`),
    );
    const pick = pickUploadLinks(3, requestAll);

    const third = pick.mint(2, "c");
    const first = pick.mint(0, "a");
    expect(requestAll).not.toHaveBeenCalled();
    const second = pick.mint(1, "b");

    await expect(Promise.all([first, second, third])).resolves.toEqual([
      "ticket for a",
      "ticket for b",
      "ticket for c",
    ]);
    expect(requestAll).toHaveBeenCalledTimes(1);
    expect(requestAll).toHaveBeenCalledWith(
      ["a", "b", "c"],
      expect.any(AbortSignal),
    );
  });

  it("goes without a file that drops out", async () => {
    const requestAll = vi.fn(async (bodies: string[]) =>
      bodies.map((body) => `ticket for ${body}`),
    );
    const pick = pickUploadLinks(3, requestAll);

    const first = pick.mint(0, "a");
    pick.drop(1);
    const third = pick.mint(2, "c");

    await expect(Promise.all([first, third])).resolves.toEqual([
      "ticket for a",
      "ticket for c",
    ]);
    expect(requestAll).toHaveBeenCalledWith(
      ["a", "c"],
      expect.any(AbortSignal),
    );
  });

  it("asks nothing when every file drops out", () => {
    const requestAll = vi.fn(async () => []);
    const pick = pickUploadLinks(2, requestAll);

    pick.drop(0);
    pick.drop(1);

    expect(requestAll).not.toHaveBeenCalled();
  });

  it("fails every file of the pick when the request fails", async () => {
    const refusal = new Error("429");
    const pick = pickUploadLinks(2, async () => {
      throw refusal;
    });

    const first = pick.mint(0, "a");
    const second = pick.mint(1, "b");

    await expect(first).rejects.toBe(refusal);
    await expect(second).rejects.toBe(refusal);
  });

  it("fails a file whose ticket didn't come back", async () => {
    const pick = pickUploadLinks(2, async () => ["only one"]);

    const first = pick.mint(0, "a");
    const second = pick.mint(1, "b");

    await expect(first).resolves.toBe("only one");
    await expect(second).rejects.toThrow("short");
  });

  it("refuses a second ask from the same file, and a drop after asking changes nothing", async () => {
    const requestAll = vi.fn(async (bodies: string[]) => bodies);
    const pick = pickUploadLinks(2, requestAll);

    const first = pick.mint(0, "a");
    pick.drop(0);
    await expect(pick.mint(0, "again")).rejects.toThrow("already asked");
    const second = pick.mint(1, "b");

    await expect(Promise.all([first, second])).resolves.toEqual(["a", "b"]);
    expect(requestAll).toHaveBeenCalledTimes(1);
  });

  it("stops a removed file's wait, and leaves it out of the pick's request", async () => {
    const requestAll = vi.fn(async (bodies: string[]) => bodies);
    const pick = pickUploadLinks(2, requestAll);
    const removed = new AbortController();

    const first = pick.mint(0, "a", removed.signal);
    removed.abort(new Error("removed"));
    await expect(first).rejects.toThrow("removed");
    const second = pick.mint(1, "b");

    await expect(second).resolves.toBe("b");
    expect(requestAll).toHaveBeenCalledWith(["b"], expect.any(AbortSignal));
  });

  it("aborts the pick's request once every file that asked is removed", async () => {
    let heard: AbortSignal | undefined;
    const pick = pickUploadLinks(2, (bodies: string[], signal) => {
      heard = signal;
      return new Promise<string[]>(() => undefined);
    });
    const first = new AbortController();
    const second = new AbortController();

    const one = pick.mint(0, "a", first.signal);
    const two = pick.mint(1, "b", second.signal);
    first.abort(new Error("removed"));
    expect(heard?.aborted).toBe(false);
    second.abort(new Error("removed"));

    expect(heard?.aborted).toBe(true);
    await expect(one).rejects.toThrow("removed");
    await expect(two).rejects.toThrow("removed");
  });

  it("sends nothing when every file was removed before the last asked", () => {
    const requestAll = vi.fn(async (bodies: string[]) => bodies);
    const pick = pickUploadLinks(2, requestAll);
    const removed = new AbortController();
    removed.abort(new Error("removed"));

    void pick.mint(0, "a", removed.signal).catch(() => undefined);
    pick.drop(1);

    expect(requestAll).not.toHaveBeenCalled();
  });
});

describe("gatherUploadLinks (files picked one at a time, #9544)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const asking = () => {
    const requestAll = vi.fn<
      (bodies: string[], signal: AbortSignal) => Promise<string[]>
    >(async (bodies) => bodies.map((body) => `ticket for ${body}`));
    return { requestAll, links: gatherUploadLinks(requestAll) };
  };

  it("asks once it has been quiet, for every file that asked meanwhile", async () => {
    const { requestAll, links } = asking();

    const first = links.mint("a");
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.quietMs - 1);
    const second = links.mint("b");
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.quietMs - 1);
    expect(requestAll).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);

    expect(requestAll).toHaveBeenCalledTimes(1);
    expect(requestAll).toHaveBeenCalledWith(
      ["a", "b"],
      expect.any(AbortSignal),
    );
    await expect(Promise.all([first, second])).resolves.toEqual([
      "ticket for a",
      "ticket for b",
    ]);
  });

  it("keeps the first file waiting no longer than the latest, however fast the taps", async () => {
    const { requestAll, links } = asking();

    void links.mint("a");
    for (const body of ["b", "c", "d", "e"]) {
      await vi.advanceTimersByTimeAsync(600);
      void links.mint(body);
    }
    expect(requestAll).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.latestMs - 2400);

    expect(requestAll).toHaveBeenCalledWith(
      ["a", "b", "c", "d", "e"],
      expect.any(AbortSignal),
    );
  });

  it("asks as soon as a request is full, and starts the next with what follows", async () => {
    const { requestAll, links } = asking();
    const bodies = Array.from({ length: GATHER_LINKS.most + 1 }, (_, i) =>
      String(i),
    );

    const tickets = bodies.map((body) => links.mint(body));
    expect(requestAll).toHaveBeenCalledTimes(1);
    expect(requestAll.mock.calls[0]![0]).toEqual(bodies.slice(0, -1));
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.quietMs);

    expect(requestAll).toHaveBeenCalledTimes(2);
    expect(requestAll.mock.calls[1]![0]).toEqual(["10"]);
    await expect(tickets.at(-1)).resolves.toBe("ticket for 10");
  });

  it("starts over after a request: the next file waits its own quiet", async () => {
    const { requestAll, links } = asking();

    void links.mint("a");
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.quietMs);
    void links.mint("b");
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.quietMs - 1);
    expect(requestAll).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);

    expect(requestAll.mock.calls.map(([asked]) => asked)).toEqual([
      ["a"],
      ["b"],
    ]);
  });

  it("leaves out a file removed while it waits, and asks nothing when none is left", async () => {
    const { requestAll, links } = asking();
    const removed = new AbortController();

    const gone = links.mint("a", removed.signal);
    const kept = links.mint("b");
    removed.abort(new Error("removed"));
    await expect(gone).rejects.toThrow("removed");
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.quietMs);
    expect(requestAll).toHaveBeenCalledWith(["b"], expect.any(AbortSignal));
    await expect(kept).resolves.toBe("ticket for b");

    const alone = new AbortController();
    const only = links.mint("c", alone.signal);
    alone.abort(new Error("removed"));
    await expect(only).rejects.toThrow("removed");
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.latestMs);
    expect(requestAll).toHaveBeenCalledTimes(1);
  });

  it("refuses a file already removed, without waiting", async () => {
    const { requestAll, links } = asking();
    const removed = new AbortController();
    removed.abort(new Error("removed"));

    await expect(links.mint("a", removed.signal)).rejects.toThrow("removed");
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.latestMs);
    expect(requestAll).not.toHaveBeenCalled();
  });

  it("aborts a request that went once every file in it is removed", async () => {
    let heard: AbortSignal | undefined;
    const links = gatherUploadLinks((_bodies: string[], signal) => {
      heard = signal;
      return new Promise<string[]>(() => undefined);
    });
    const first = new AbortController();
    const second = new AbortController();

    const one = links.mint("a", first.signal);
    const two = links.mint("b", second.signal);
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.quietMs);
    first.abort(new Error("removed"));
    expect(heard?.aborted).toBe(false);
    second.abort(new Error("removed"));

    expect(heard?.aborted).toBe(true);
    await expect(one).rejects.toThrow("removed");
    await expect(two).rejects.toThrow("removed");
  });

  it("fails every file of a request that failed, and only those", async () => {
    const refusal = new Error("429");
    const requestAll = vi
      .fn(async (bodies: string[]) => bodies)
      .mockRejectedValueOnce(refusal);
    const links = gatherUploadLinks(requestAll);

    const first = links.mint("a");
    const second = links.mint("b");
    first.catch(() => undefined);
    second.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.quietMs);
    await expect(first).rejects.toBe(refusal);
    await expect(second).rejects.toBe(refusal);

    const third = links.mint("c");
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.quietMs);
    await expect(third).resolves.toBe("c");
  });

  it("fails a file whose ticket didn't come back", async () => {
    const links = gatherUploadLinks(async () => ["only one"]);

    const first = links.mint("a");
    const second = links.mint("b");
    second.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.quietMs);

    await expect(first).resolves.toBe("only one");
    await expect(second).rejects.toThrow("short");
  });
});

describe("the pace link requests keep (#9544)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("lets four go at once, then one every twelve seconds, so no minute holds more than nine", async () => {
    const pace = requestPace(LINK_PACE);
    const went: number[] = [];
    const from = performance.now();
    for (let at = 0; at <= 180_000; at += 100) {
      if (pace.waitMs() <= 0) {
        pace.count();
        went.push(performance.now() - from);
      }
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(went.slice(0, 6)).toEqual([0, 100, 200, 300, 12_000, 24_000]);
    for (const start of went) {
      const inMinute = went.filter((at) => at >= start && at < start + 60_000);
      expect(inMinute.length).toBeLessThanOrEqual(9);
    }
  });

  it("holds a request that is due, and sends what asked meanwhile with it, ten at a time", async () => {
    const requestAll = vi.fn(async (bodies: string[]) => bodies);
    let go = () => {};
    const hold = vi
      .fn<() => Promise<void> | null>()
      .mockReturnValueOnce(new Promise((resolve) => (go = resolve)))
      .mockReturnValue(null);
    const links = gatherUploadLinks(requestAll, GATHER_LINKS, hold);

    const first = links.mint("0");
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.quietMs);
    const rest = Array.from({ length: 11 }, (_, at) => links.mint(`${at + 1}`));
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.latestMs);
    expect(requestAll).not.toHaveBeenCalled();
    expect(hold).toHaveBeenCalledTimes(1);

    go();
    await expect(Promise.all([first, ...rest])).resolves.toHaveLength(12);
    expect(requestAll.mock.calls.map(([bodies]) => bodies.length)).toEqual([
      10, 2,
    ]);
  });

  it("asks for nothing when everything held was removed", async () => {
    const requestAll = vi.fn(async (bodies: string[]) => bodies);
    let go = () => {};
    const hold = vi.fn(() => new Promise<void>((resolve) => (go = resolve)));
    const links = gatherUploadLinks(requestAll, GATHER_LINKS, hold);
    const removed = new AbortController();
    const link = links.mint("a", removed.signal);
    await vi.advanceTimersByTimeAsync(GATHER_LINKS.quietMs);

    removed.abort();
    await expect(link).rejects.toBeDefined();
    go();
    await vi.advanceTimersByTimeAsync(0);

    expect(requestAll).not.toHaveBeenCalled();
    expect(hold).toHaveBeenCalledTimes(1);
  });
});
