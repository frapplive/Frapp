import { beforeEach, describe, expect, test, vi } from "vitest";

const presentedChatPushMessageIds = vi.hoisted(() =>
  vi.fn(async (): Promise<string[]> => []),
);
const dismissDeletedMessagePushes = vi.hoisted(() =>
  vi.fn<(ids: ReadonlySet<string>) => Promise<void>>(async () => {}),
);
vi.mock("./push", () => ({
  presentedChatPushMessageIds,
  dismissDeletedMessagePushes,
}));
// The hook's own imports; the pass under test needs neither.
vi.mock("@repo/hooks", () => ({ useFrappClient: vi.fn() }));
vi.mock("@/lib/auth-session", () => ({ useAuthSession: vi.fn() }));
vi.mock("react-native", () => ({ AppState: {} }));

import {
  DELETED_PUSH_CHUNK_SIZE,
  sweepDeletedPushes,
} from "./use-deleted-push-sweep";

describe("sweepDeletedPushes (#5154)", () => {
  beforeEach(() => {
    presentedChatPushMessageIds.mockReset();
    dismissDeletedMessagePushes.mockClear();
  });

  test("an empty tray asks the server nothing", async () => {
    presentedChatPushMessageIds.mockResolvedValue([]);
    const ask = vi.fn(async () => []);

    await sweepDeletedPushes(ask);

    expect(ask).not.toHaveBeenCalled();
    expect(dismissDeletedMessagePushes).not.toHaveBeenCalled();
  });

  test("takes out only the pushes the server answers as deleted", async () => {
    presentedChatPushMessageIds.mockResolvedValue(["m1", "m2", "m3"]);
    const ask = vi.fn(async () => ["m2"]);

    await sweepDeletedPushes(ask);

    expect(ask).toHaveBeenCalledWith(["m1", "m2", "m3"]);
    expect(dismissDeletedMessagePushes).toHaveBeenCalledWith(new Set(["m2"]));
  });

  test("asks in chunks the route accepts, and a failed chunk leaves its pushes", async () => {
    const ids = Array.from(
      { length: DELETED_PUSH_CHUNK_SIZE + 5 },
      (_, i) => `m${i}`,
    );
    presentedChatPushMessageIds.mockResolvedValue(ids);
    const ask = vi
      .fn<(chunk: string[]) => Promise<string[]>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce([`m${DELETED_PUSH_CHUNK_SIZE}`]);

    await sweepDeletedPushes(ask);

    expect(ask).toHaveBeenCalledTimes(2);
    expect(ask.mock.calls[0]![0]).toHaveLength(DELETED_PUSH_CHUNK_SIZE);
    expect(ask.mock.calls[1]![0]).toHaveLength(5);
    expect(dismissDeletedMessagePushes).toHaveBeenCalledTimes(1);
    expect(dismissDeletedMessagePushes).toHaveBeenCalledWith(
      new Set([`m${DELETED_PUSH_CHUNK_SIZE}`]),
    );
  });

  test("a sweep cancelled while it waits dismisses nothing", async () => {
    presentedChatPushMessageIds.mockResolvedValue(["m1"]);
    let cancelled = false;
    const ask = vi.fn(async () => {
      cancelled = true;
      return ["m1"];
    });

    await sweepDeletedPushes(ask, () => cancelled);

    expect(dismissDeletedMessagePushes).not.toHaveBeenCalled();
  });
});
