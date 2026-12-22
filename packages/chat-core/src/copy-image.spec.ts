import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CopyImageError,
  COPYING_NOTICE_MS,
  runImageCopy,
  takeClipboard,
} from "./copy-image";

/** What a member was told, and what was recorded, in order. */
let said: string[];
let recorded: { ok: boolean; why?: string }[];
const outcome = {
  copying: () => said.push("copying"),
  copied: () => said.push("copied"),
  failed: () => said.push("failed"),
  record: (result: { ok: boolean; why?: string }) => recorded.push(result),
};

/** A write that settles when told to. */
function held() {
  let land = () => undefined as void;
  let fail: (error: unknown) => void = () => undefined;
  const write = vi.fn<(isLatest: () => boolean) => Promise<void>>(
    () =>
      new Promise((resolve, reject) => {
        land = resolve;
        fail = reject;
      }),
  );
  return { write, land: () => land(), fail: (error: unknown) => fail(error) };
}

beforeEach(() => {
  vi.useFakeTimers();
  said = [];
  recorded = [];
});
afterEach(() => {
  vi.useRealTimers();
});

describe("takeClipboard", () => {
  it("goes to the latest press", () => {
    const first = takeClipboard();
    expect(first()).toBe(true);
    const second = takeClipboard();
    expect(first()).toBe(false);
    expect(second()).toBe(true);
  });
});

describe("runImageCopy", () => {
  it("writes inside the press, and says only that it copied when it is quick", async () => {
    const copy = held();
    const done = runImageCopy("a", copy.write, outcome);
    expect(copy.write).toHaveBeenCalledTimes(1);
    copy.land();
    await done;
    vi.advanceTimersByTime(COPYING_NOTICE_MS);
    expect(said).toEqual(["copied"]);
    expect(recorded).toEqual([{ ok: true }]);
  });

  it("says it is on its way once it takes a while, then how it ended", async () => {
    const copy = held();
    const done = runImageCopy("a", copy.write, outcome);
    vi.advanceTimersByTime(COPYING_NOTICE_MS);
    expect(said).toEqual(["copying"]);
    copy.fail(new CopyImageError("download"));
    await done;
    expect(said).toEqual(["copying", "failed"]);
    expect(recorded).toEqual([{ ok: false, why: "download" }]);
  });

  it("records an error of the clipboard's own as refused", async () => {
    await runImageCopy("a", () => Promise.reject(new Error("no")), outcome);
    expect(recorded).toEqual([{ ok: false, why: "refused" }]);
  });

  it("joins the copy already on its way for the same picture, and copies again after it", async () => {
    const copy = held();
    const first = runImageCopy("a", copy.write, outcome);
    expect(runImageCopy("a", copy.write, outcome)).toBe(first);
    expect(copy.write).toHaveBeenCalledTimes(1);
    copy.land();
    await first;
    void runImageCopy("a", copy.write, outcome);
    expect(copy.write).toHaveBeenCalledTimes(2);
    copy.land();
  });

  it("says nothing for a copy something newer replaced", async () => {
    const old = held();
    const replaced = runImageCopy("a", old.write, outcome);
    takeClipboard();
    expect(old.write.mock.calls[0]![0]()).toBe(false);
    vi.advanceTimersByTime(COPYING_NOTICE_MS);
    old.fail(new CopyImageError("replaced"));
    await replaced;
    expect(said).toEqual([]);
    expect(recorded).toEqual([{ ok: false, why: "replaced" }]);
  });

  it("starts over for a picture whose first copy was replaced", async () => {
    const copy = held();
    const first = runImageCopy("a", copy.write, outcome);
    const fail = copy.fail;
    takeClipboard();
    fail(new CopyImageError("replaced"));
    const again = runImageCopy("a", copy.write, outcome);
    expect(again).not.toBe(first);
    expect(copy.write).toHaveBeenCalledTimes(2);
    copy.land();
    await Promise.all([first, again]);
    expect(said).toEqual(["copied"]);
  });
});
