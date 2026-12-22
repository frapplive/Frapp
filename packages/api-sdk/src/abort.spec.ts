import { describe, expect, it } from "vitest";
import { abortable, abortReason, throwIfAborted } from "./abort";

/**
 * A phone's controller: its signal has `aborted` and the event, and nothing
 * else (#8708). The phone app's own specs run on the real one
 * (`apps/mobile/vitest.setup.ts`).
 */
function phoneController() {
  const signal = Object.assign(new EventTarget(), { aborted: false });
  return {
    signal: signal as unknown as AbortSignal,
    abort: () => {
      signal.aborted = true;
      signal.dispatchEvent(new Event("abort"));
    },
  };
}

/** What the error reporter reads as a cancel, and drops. */
const CANCEL = expect.objectContaining({ name: "AbortError" });

describe("reading a phone's AbortSignal", () => {
  it("lets a live signal through, and none at all", () => {
    expect(() => throwIfAborted(phoneController().signal)).not.toThrow();
    expect(() => throwIfAborted(undefined)).not.toThrow();
  });

  it("throws an AbortError once stopped", () => {
    const { signal, abort } = phoneController();
    abort();
    expect(abortReason(signal)).toEqual(CANCEL);
    expect(() => throwIfAborted(signal)).toThrow("The operation was aborted.");
  });

  it("keeps the reason where the runtime has one", () => {
    const controller = new AbortController();
    const reason = new Error("removed");
    controller.abort(reason);
    expect(abortReason(controller.signal)).toBe(reason);
    expect(() => throwIfAborted(controller.signal)).toThrow(reason);
  });
});

describe("abortable", () => {
  it("answers as the promise does while nobody stops it", async () => {
    const { signal } = phoneController();
    const failure = new Error("no");
    await expect(abortable(Promise.resolve("ok"), signal)).resolves.toBe("ok");
    await expect(abortable(Promise.resolve("ok"))).resolves.toBe("ok");
    await expect(abortable(Promise.reject(failure), signal)).rejects.toBe(
      failure,
    );
  });

  it("lets go at once when stopped, before or during the wait", async () => {
    const { signal, abort } = phoneController();
    const during = abortable(new Promise<never>(() => {}), signal);
    abort();
    await expect(during).rejects.toEqual(CANCEL);
    await expect(
      abortable(new Promise<never>(() => {}), signal),
    ).rejects.toEqual(CANCEL);
  });
});
