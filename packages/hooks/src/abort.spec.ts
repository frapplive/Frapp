import { describe, expect, it } from "vitest";
import { abortReason, throwIfAborted } from "./abort";
import { waitOutRateLimit } from "./rate-limit-waits";

/** A phone's signal: `aborted` and the event, and nothing else (#8708). */
function phoneSignal(aborted: boolean): AbortSignal {
  return {
    aborted,
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as AbortSignal;
}

describe("reading a phone's AbortSignal", () => {
  it("lets a live signal through, and none at all", () => {
    expect(() => throwIfAborted(phoneSignal(false))).not.toThrow();
    expect(() => throwIfAborted(undefined)).not.toThrow();
  });

  it("throws an AbortError once stopped, which the error reporter drops", () => {
    let thrown: unknown;
    try {
      throwIfAborted(phoneSignal(true));
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(Error);
    expect((thrown as Error).name).toBe("AbortError");
  });

  it("keeps the reason where the runtime has one", () => {
    const controller = new AbortController();
    const reason = new Error("removed");
    controller.abort(reason);
    expect(abortReason(controller.signal)).toBe(reason);
    expect(() => throwIfAborted(controller.signal)).toThrow(reason);
  });

  it("asks for a pick's links on a phone, and never once stopped", async () => {
    await expect(
      waitOutRateLimit(async () => "links", { signal: phoneSignal(false) }),
    ).resolves.toBe("links");
    await expect(
      waitOutRateLimit(async () => "links", { signal: phoneSignal(true) }),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
});
