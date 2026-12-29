import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useComposerHold } from "./use-chat-timeout";

// The member's own read, and this device's 30-second clock, held still so
// the test moves them.
const reads = vi.hoisted(() => ({
  data: undefined as
    | { until: string | null; mutes: { channel_id: string | null }[] }
    | undefined,
  tick: 0,
  stopped: null as { until: string | null } | null,
  reread: vi.fn(),
}));
vi.mock("./shared-conversations", () => ({
  useSharedConversations: ({ enabled }: { enabled: boolean }) => ({
    data: enabled ? { stopped: reads.stopped, councils: [] } : undefined,
    refetch: reads.reread,
  }),
}));
vi.mock("@tanstack/react-query", async (actual) => ({
  ...(await actual<typeof import("@tanstack/react-query")>()),
  useQuery: () => ({ data: reads.data }),
}));
vi.mock("./use-now", () => ({ useNow: () => reads.tick }));
vi.mock("./use-frapp-client", () => ({
  useActiveChapterId: () => "chapter-1",
  useFrappClient: () => ({}),
}));

const GENERAL = { id: "ch-general", name: "general", type: "PUBLIC" };
const START = Date.parse("2026-12-19T20:00:00.000Z");
const at = (ms: number) => new Date(START + ms).toISOString();

// Paul, 2026-12-19 (#8299): the box counts down on the device's clock and
// the composer comes back by itself the moment the timeout ends.
describe("useComposerHold", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    reads.tick = START;
    reads.data = undefined;
    reads.stopped = null;
    reads.reread.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it("lets the composer back when the timeout ends between ticks", () => {
    reads.data = { until: at(90_000), mutes: [] };
    const { result, rerender } = renderHook(() => useComposerHold(GENERAL));
    expect(result.current).toMatchObject({
      kind: "timeout",
      title: "Timed out",
      detail: "2 minutes left",
      label: "Timed out, 2 minutes left",
    });
    // The 30-second clock has not ticked past the end; the device's timer
    // takes the box away anyway.
    act(() => {
      vi.advanceTimersByTime(90_100);
    });
    rerender();
    expect(result.current).toBeNull();
  });

  it("holds again for a new timeout that arrives after one ended", () => {
    reads.data = { until: at(10_000), mutes: [] };
    const { result, rerender } = renderHook(() => useComposerHold(GENERAL));
    act(() => {
      vi.advanceTimersByTime(10_100);
    });
    rerender();
    expect(result.current).toBeNull();
    reads.data = { until: at(3_600_000), mutes: [] };
    rerender();
    expect(result.current).toMatchObject({ kind: "timeout" });
    expect(result.current?.detail).toBe("1 hour left");
  });

  it("holds Frapp's stop between chapters only, and reads the list again as it ends", () => {
    reads.stopped = { until: at(90_000) };
    // A chapter's own timeout doesn't reach between chapters.
    reads.data = { until: at(3_600_000), mutes: [] };
    const between = { id: "s-1", name: "Presidents", type: "COUNCIL_JOB" };
    const { result, rerender } = renderHook(
      ({ channel }) => useComposerHold(channel),
      { initialProps: { channel: GENERAL } },
    );
    expect(result.current).toMatchObject({ kind: "timeout" });
    rerender({ channel: between });
    expect(result.current).toMatchObject({
      kind: "stop",
      endsAt: START + 90_000,
    });
    expect(reads.reread).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(90_100);
    });
    rerender({ channel: between });
    expect(result.current).toBeNull();
    expect(reads.reread).toHaveBeenCalledTimes(1);
  });

  it("holds a mute with no end, and never a DM", () => {
    reads.data = { until: null, mutes: [{ channel_id: "ch-general" }] };
    const { result, rerender } = renderHook(
      ({ channel }) => useComposerHold(channel),
      { initialProps: { channel: GENERAL as typeof GENERAL } },
    );
    expect(result.current).toMatchObject({
      kind: "mute",
      title: "Muted in #general",
      endsAt: null,
    });
    act(() => {
      vi.advanceTimersByTime(7 * 86_400_000);
    });
    rerender({ channel: GENERAL });
    expect(result.current).toMatchObject({ kind: "mute" });
    reads.data = { until: at(3_600_000_000), mutes: [{ channel_id: null }] };
    rerender({ channel: { id: "dm-1", name: "Cole", type: "DM" } });
    expect(result.current).toBeNull();
  });
});
