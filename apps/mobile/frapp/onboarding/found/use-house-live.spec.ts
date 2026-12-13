/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  appStateListeners: new Set<(next: string) => void>(),
  supabase: { id: "client" } as { id: string } | null,
  attach: vi.fn(),
  detach: vi.fn(),
  invalidate: vi.fn(),
  configured: null as null | ((channel: unknown) => unknown),
}));

vi.mock("react-native", () => ({
  AppState: {
    addEventListener: (_event: string, listener: (next: string) => void) => {
      state.appStateListeners.add(listener);
      return { remove: () => state.appStateListeners.delete(listener) };
    },
  },
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: state.invalidate }),
}));
vi.mock("@repo/chat-core/topic-attach", () => ({
  attachTopicChannel: (
    client: unknown,
    topic: string,
    configure: (channel: unknown) => unknown,
    options: unknown,
  ) => {
    state.attach(client, topic, options);
    state.configured = configure;
    return state.detach;
  },
}));
vi.mock("@/lib/supabase", () => ({ getSupabaseClient: () => state.supabase }));

import { CHANGE_EVENT } from "@repo/chat-core/change-topics";
import { houseKey } from "@repo/hooks";
import { FOUNDING_HOUSE_REREAD_MS } from "@repo/hooks/founding";
import { useHouseLive } from "./use-house-live";

/** Fires the broadcast handler the hook gave its channel. */
function ping() {
  const handlers: Array<() => void> = [];
  const channel = {
    on: (_type: string, filter: { event: string }, handler: () => void) => {
      if (filter.event === CHANGE_EVENT) handlers.push(handler);
      return channel;
    },
  };
  state.configured?.(channel);
  for (const handler of handlers) handler();
}

/**
 * The live house while the founder watches brothers move in (Cutover 4.4,
 * #6562): the house's change ping, the app coming back to the front and a
 * modest interval each read the house again; nothing attaches without a
 * chapter or while the screen isn't up.
 */
describe("useHouseLive", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    state.appStateListeners.clear();
    state.supabase = { id: "client" };
    state.attach.mockClear();
    state.detach.mockClear();
    state.invalidate.mockClear();
    state.configured = null;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("listens on the chapter's private house topic and re-reads the house on each ping", () => {
    const { unmount } = renderHook(() => useHouseLive("ch-north"));
    expect(state.attach).toHaveBeenCalledWith(
      state.supabase,
      "house:ch-north",
      { private: true },
    );
    ping();
    expect(state.invalidate).toHaveBeenCalledWith({
      queryKey: houseKey("ch-north"),
    });
    unmount();
    expect(state.detach).toHaveBeenCalledTimes(1);
  });

  it("heals a missed ping on the interval and when the app comes back", () => {
    const { unmount } = renderHook(() => useHouseLive("ch-north"));
    vi.advanceTimersByTime(FOUNDING_HOUSE_REREAD_MS);
    expect(state.invalidate).toHaveBeenCalledTimes(1);
    for (const listener of state.appStateListeners) listener("background");
    expect(state.invalidate).toHaveBeenCalledTimes(1);
    for (const listener of state.appStateListeners) listener("active");
    expect(state.invalidate).toHaveBeenCalledTimes(2);
    unmount();
    vi.advanceTimersByTime(FOUNDING_HOUSE_REREAD_MS * 3);
    expect(state.invalidate).toHaveBeenCalledTimes(2);
    expect(state.appStateListeners.size).toBe(0);
  });

  it("attaches nothing without a chapter, or while off", () => {
    renderHook(() => useHouseLive(null)).unmount();
    renderHook(() => useHouseLive("ch-north", { enabled: false })).unmount();
    vi.advanceTimersByTime(FOUNDING_HOUSE_REREAD_MS * 2);
    expect(state.attach).not.toHaveBeenCalled();
    expect(state.invalidate).not.toHaveBeenCalled();
  });
});
