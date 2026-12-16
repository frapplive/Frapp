/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  on: true,
  get: vi.fn(),
}));

vi.mock("./use-frapp-client", () => ({
  useFrappClient: () => ({ GET: state.get }),
  useActiveChapterId: () => "chapter-1",
}));
vi.mock("./chapter-gates", () => ({ useMeetingsOn: () => state.on }));

const { useEventRecordingNow } = await import("./use-meetings");

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
  >
    {children}
  </QueryClientProvider>
);
const rows = (...eventIds: string[]) => ({
  data: eventIds.map((event_id) => ({
    meeting_id: `m-${event_id}`,
    event_id,
    user_id: "u2",
    started_at: "2026-12-15T21:00:00.000Z",
  })),
});

beforeEach(() => {
  state.on = true;
  state.get.mockReset().mockResolvedValue(rows("e1"));
});

/**
 * The Recording mark's one rule, for the phone's and web's event pages
 * (#8045): a phone is recording this event's meeting now.
 */
describe("useEventRecordingNow", () => {
  it("says a phone is recording this event, and not when only another event is recorded", async () => {
    const mine = renderHook(() => useEventRecordingNow("e1"), { wrapper });
    await waitFor(() => expect(mine.result.current).toBe(true));
    const other = renderHook(() => useEventRecordingNow("e9"), { wrapper });
    await waitFor(() => expect(state.get).toHaveBeenCalledTimes(2));
    expect(other.result.current).toBe(false);
  });

  it("doesn't ask at all where Meetings is off, while the page doesn't ask, or with no event", async () => {
    state.on = false;
    const off = renderHook(() => useEventRecordingNow("e1"), { wrapper });
    const notAsked = (() => {
      state.on = true;
      return renderHook(() => useEventRecordingNow("e1", { enabled: false }), {
        wrapper,
      });
    })();
    const noEvent = renderHook(() => useEventRecordingNow(null), { wrapper });
    await new Promise((done) => setTimeout(done, 20));
    expect(off.result.current).toBe(false);
    expect(notAsked.result.current).toBe(false);
    expect(noEvent.result.current).toBe(false);
    // `off` rendered while Meetings was off; the other two never ask.
    expect(state.get).not.toHaveBeenCalled();
  });
});
