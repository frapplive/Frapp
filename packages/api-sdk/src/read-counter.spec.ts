import { afterEach, describe, expect, it, vi } from "vitest";
import { createFrappClient } from "./client";
import { noteApiRequest, setApiReadListener } from "./read-counter";

describe("the API read count (#7604)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("counts each read that goes out, never a write", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );
    const heard = vi.fn();
    const off = setApiReadListener(heard);
    const client = createFrappClient({ baseUrl: "http://api.test" });
    await client.GET("/health");
    await client.GET("/health");
    expect(heard).toHaveBeenCalledTimes(2);
    noteApiRequest("POST");
    noteApiRequest("HEAD");
    expect(heard).toHaveBeenCalledTimes(3);
    off();
    await client.GET("/health");
    expect(heard).toHaveBeenCalledTimes(3);
  });

  // #8162: the stall alarm tells a slow network from a stuck screen by the
  // reads still unanswered, so each read says when it is answered, once.
  it("says once when each read is answered, failed or timed out", async () => {
    const answered = vi.fn();
    const heard = vi.fn(() => answered);
    const off = setApiReadListener(heard);
    const client = createFrappClient({ baseUrl: "http://api.test" });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 200 })),
    );
    await client.GET("/health");
    expect(answered).toHaveBeenLastCalledWith(true);
    expect(answered).toHaveBeenCalledTimes(1);

    // A non-2xx answer is a failed read: a retry may follow.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("busy", { status: 429 })),
    );
    await client.GET("/health");
    expect(answered).toHaveBeenLastCalledWith(false);
    answered.mockClear();
    heard.mockClear();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Network request failed");
      }),
    );
    await expect(client.GET("/health")).rejects.toThrow();
    expect(answered).toHaveBeenLastCalledWith(false);
    expect(answered).toHaveBeenCalledTimes(1);

    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        "fetch",
        vi.fn(() => new Promise<Response>(() => undefined)),
      );
      const hung = client.GET("/health").catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(120_000);
      expect(await hung).toBeInstanceOf(Error);
      expect(answered).toHaveBeenLastCalledWith(false);
      expect(answered).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }

    // A write is not a read: nothing to answer.
    noteApiRequest("POST")(true);
    expect(heard).toHaveBeenCalledTimes(2);
    expect(answered).toHaveBeenCalledTimes(2);

    // Answering twice counts once.
    const done = noteApiRequest("GET");
    done(true);
    done(false);
    expect(answered).toHaveBeenCalledTimes(3);
    expect(answered).toHaveBeenLastCalledWith(true);
    off();
  });

  it("taking off an old listener leaves a later one in place", () => {
    const first = vi.fn();
    const second = vi.fn();
    const offFirst = setApiReadListener(first);
    const offSecond = setApiReadListener(second);
    offFirst();
    noteApiRequest("GET");
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    offSecond();
  });
});
