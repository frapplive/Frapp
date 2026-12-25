import { describe, expect, it, vi } from "vitest";
import { RATE_LIMIT_WAITS_MS, waitOutRateLimit } from "./rate-limit-waits";

const limited = { statusCode: 429, message: "Too many requests" };

describe("waitOutRateLimit", () => {
  it("waits after a 429 and returns what the next try gets", async () => {
    const sleep = vi.fn<(ms: number) => Promise<void>>(async () => {});
    const call = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(limited)
      .mockResolvedValueOnce("link");
    await expect(waitOutRateLimit(call, { sleep })).resolves.toBe("link");
    expect(call).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(RATE_LIMIT_WAITS_MS[0]);
  });

  it("outlasts the API's one-minute window before it gives up", () => {
    const total = RATE_LIMIT_WAITS_MS.reduce((sum, wait) => sum + wait, 0);
    expect(total).toBeGreaterThan(60_000);
  });

  it("throws the last 429 after every wait, and says it gave up", async () => {
    const sleep = vi.fn<(ms: number) => Promise<void>>(async () => {});
    const onGaveUp = vi.fn();
    const call = vi.fn(async () => {
      throw limited;
    });
    await expect(waitOutRateLimit(call, { sleep, onGaveUp })).rejects.toBe(
      limited,
    );
    expect(call).toHaveBeenCalledTimes(RATE_LIMIT_WAITS_MS.length + 1);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([
      ...RATE_LIMIT_WAITS_MS,
    ]);
    expect(onGaveUp).toHaveBeenCalledWith(limited);
  });

  it("throws any other failure at once, with no wait", async () => {
    const sleep = vi.fn<(ms: number) => Promise<void>>(async () => {});
    const refused = { statusCode: 403 };
    const call = vi.fn(async () => {
      throw refused;
    });
    await expect(waitOutRateLimit(call, { sleep })).rejects.toBe(refused);
    expect(call).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("checks before every try, and stops when the check throws", async () => {
    const sleep = vi.fn<(ms: number) => Promise<void>>(async () => {});
    const switched = new Error("switched chapter");
    const beforeEach = vi
      .fn<() => void>()
      .mockImplementationOnce(() => {})
      .mockImplementationOnce(() => {
        throw switched;
      });
    const call = vi.fn(async () => {
      throw limited;
    });
    await expect(
      waitOutRateLimit(call, { sleep, beforeEach }),
    ).rejects.toBe(switched);
    expect(call).toHaveBeenCalledTimes(1);
  });
});

describe("waitOutRateLimit's stops", () => {
  it("stops mid-wait when its signal aborts, and asks no more", async () => {
    const controller = new AbortController();
    const call = vi.fn(async () => {
      throw limited;
    });
    const never = () => new Promise<void>(() => {});
    const pending = waitOutRateLimit(call, {
      sleep: never,
      signal: controller.signal,
    });
    controller.abort(new Error("removed"));
    await expect(pending).rejects.toThrow("removed");
    expect(call).toHaveBeenCalledTimes(1);
  });

  it("leaves a busy server's 429 to the callers' own retries", async () => {
    const sleep = vi.fn<(ms: number) => Promise<void>>(async () => {});
    const busy = { statusCode: 429, message: "Rate exceeded." };
    const call = vi.fn(async () => {
      throw busy;
    });
    await expect(waitOutRateLimit(call, { sleep })).rejects.toBe(busy);
    expect(sleep).not.toHaveBeenCalled();
  });
});
