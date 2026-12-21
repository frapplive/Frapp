import { describe, expect, it, vi } from "vitest";
import { pickUploadLinks } from "./pick-upload-links";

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
