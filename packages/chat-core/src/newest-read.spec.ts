import { afterEach, describe, expect, test, vi } from "vitest";
import { emptyCache, mergeServerRows } from "./cache";
import { trackNewestRead } from "./newest-read";
import { chatRealtime } from "./realtime-manager";

/** What the channel's join does with these: `realtime-manager.spec.ts`. */
describe("trackNewestRead", () => {
  const handle = { complete: vi.fn(), fail: vi.fn() };
  const begin = vi
    .spyOn(chatRealtime, "beginNewestRead")
    .mockReturnValue(handle);
  afterEach(() => vi.clearAllMocks());

  const page = mergeServerRows(emptyCache(), [
    {
      id: "m1",
      channel_id: "c1",
      sender_id: "u1",
      content: "one",
      created_at: "2026-12-24T03:00:00.000Z",
    },
    {
      id: "m2",
      channel_id: "c1",
      sender_id: "u1",
      content: "two",
      created_at: "2026-12-24T03:01:00.000Z",
    },
  ]);

  test("begins before the read goes out, and says the newest message it brought", async () => {
    const read = vi.fn(async () => {
      expect(begin).toHaveBeenCalledWith("c1");
      return page;
    });
    await expect(trackNewestRead("c1", read)).resolves.toBe(page);
    expect(handle.complete).toHaveBeenCalledWith("m2");
    expect(handle.fail).not.toHaveBeenCalled();
  });

  test("says an empty channel has none", async () => {
    await trackNewestRead("c1", async () => emptyCache());
    expect(handle.complete).toHaveBeenCalledWith(null);
  });

  test("says when the read failed, and fails with it", async () => {
    const error = new Error("offline");
    await expect(
      trackNewestRead("c1", () => Promise.reject(error)),
    ).rejects.toBe(error);
    expect(handle.fail).toHaveBeenCalledTimes(1);
    expect(handle.complete).not.toHaveBeenCalled();
  });
});
