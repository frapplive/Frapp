// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Options = {
  onSubscribed: () => void;
  onDisconnected: (status: string) => void;
};
const live = vi.hoisted(() => ({
  attached: [] as { topic: string; options: Options }[],
  invalidate: vi.fn(),
}));
vi.mock("./supabase-realtime", () => ({
  attachRealtimeChannel: (
    topic: string,
    _configure: unknown,
    options: Options,
  ) => {
    live.attached.push({ topic, options });
    return () => {};
  },
}));
const client = { invalidateQueries: live.invalidate };
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => client }));

import { isRealtimeTableLive, useRealtimeTable } from "./use-realtime-table";

const useBell = (scopeId: string | null = "user-1") =>
  useRealtimeTable({
    table: "notifications",
    scopeId,
    invalidate: [["notifications"]],
  });

beforeEach(() => {
  live.attached.length = 0;
  live.invalidate.mockClear();
});
afterEach(cleanup);

/** A ping sent while the channel was down is never sent again (#8804). */
it("reads again when the channel comes back after a drop, not on its first join", () => {
  renderHook(() => useBell());
  const { options } = live.attached[0]!;
  options.onSubscribed();
  expect(live.invalidate).not.toHaveBeenCalled();

  options.onDisconnected("CHANNEL_ERROR");
  expect(live.invalidate).not.toHaveBeenCalled();
  options.onSubscribed();
  expect(live.invalidate.mock.calls).toEqual([
    [{ queryKey: ["notifications"] }],
  ]);
});

it("says whether the table is being heard", () => {
  const view = renderHook(() => useBell());
  const heard = () => isRealtimeTableLive("notifications", "user-1");
  const { options } = live.attached[0]!;
  expect(heard()).toBe(false);
  options.onSubscribed();
  expect(heard()).toBe(true);
  expect(isRealtimeTableLive("notifications", "user-2")).toBe(false);
  expect(isRealtimeTableLive("notifications", null)).toBe(false);
  options.onDisconnected("TIMED_OUT");
  expect(heard()).toBe(false);
  options.onSubscribed();
  view.unmount();
  expect(heard()).toBe(false);
});

it("doesn't take the old channel's late close for the new one's", () => {
  const first = renderHook(() => useBell());
  const old = live.attached[0]!.options;
  old.onSubscribed();
  first.unmount();
  renderHook(() => useBell());
  live.attached[1]!.options.onSubscribed();
  old.onDisconnected("CLOSED");
  expect(isRealtimeTableLive("notifications", "user-1")).toBe(true);
});
