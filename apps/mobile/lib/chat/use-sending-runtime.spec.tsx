/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSendingRuntime } from "./use-sending-runtime";
import { purgeOldVideoFiles } from "./video-files";

const mocks = vi.hoisted(() => ({
  ctx: null as null | { chapterId: string },
  network: null as null | ((online: boolean) => void),
  flushOutbox: vi.fn(async () => undefined),
  resume: vi.fn<
    (ctx: unknown, bringBack: unknown, signal: AbortSignal) => Promise<void>
  >(async () => undefined),
}));
vi.mock("./use-chat-runtime", () => ({
  bootChatAdapters: async () => undefined,
  useChatActionContext: () => ({ ctx: mocks.ctx }),
}));
vi.mock("./chat-network-state", () => ({
  chatNetworkState: {
    subscribe: (hear: (online: boolean) => void) => {
      mocks.network = hear;
      return () => (mocks.network = null);
    },
  },
}));
vi.mock("./sending-photos", () => ({
  bringBackPhotos: vi.fn(),
  sendingPhotos: { resume: mocks.resume },
}));
vi.mock("./video-files", () => ({ purgeOldVideoFiles: vi.fn() }));
vi.mock("@repo/chat-core/chat-client", () => ({
  flushOutbox: mocks.flushOutbox,
}));
const requestUploadUrls = { mutateAsync: vi.fn() };
vi.mock("@repo/hooks", () => ({
  useRequestChatUploadUrls: () => requestUploadUrls,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.ctx = { chapterId: "ch" };
});

describe("useSendingRuntime (#9543)", () => {
  it("sends what waits at launch and each time the phone is back online", async () => {
    const { unmount } = renderHook(() => useSendingRuntime());
    await act(async () => {});
    expect(mocks.flushOutbox).toHaveBeenCalledTimes(1);
    mocks.network!(false);
    expect(mocks.flushOutbox).toHaveBeenCalledTimes(1);
    mocks.network!(true);
    expect(mocks.flushOutbox).toHaveBeenCalledTimes(2);
    unmount();
    expect(mocks.network).toBeNull();
  });

  it("takes up the photos a restart left, and stops for a chapter left behind", async () => {
    const { rerender } = renderHook(() => useSendingRuntime());
    await act(async () => {});
    expect(mocks.resume).toHaveBeenCalledTimes(1);
    const [ctx, , signal] = mocks.resume.mock.calls[0]!;
    expect(ctx).toBe(mocks.ctx);
    expect(signal.aborted).toBe(false);

    mocks.ctx = { chapterId: "another" };
    rerender();
    await act(async () => {});
    expect(signal.aborted).toBe(true);
    expect(mocks.resume.mock.calls[1]![0]).toBe(mocks.ctx);
  });

  it("waits for its member", async () => {
    mocks.ctx = null;
    renderHook(() => useSendingRuntime());
    await act(async () => {});
    // What old videos left is cleared whoever is signed in.
    expect(purgeOldVideoFiles).toHaveBeenCalledTimes(1);
    expect(mocks.flushOutbox).not.toHaveBeenCalled();
    expect(mocks.resume).not.toHaveBeenCalled();
  });
});
