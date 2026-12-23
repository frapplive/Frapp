import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

/**
 * The vote on bids' listener joins through the shared attach helper
 * (`realtime-resilience` rule 1), whose own suite is
 * `supabase-realtime.spec.tsx`. What a signal does is
 * `use-rush-bid-vote.spec.ts`'s, in `@repo/hooks`.
 */
const attachRealtimeChannel = vi.hoisted(() => vi.fn());
const release = vi.hoisted(() => vi.fn());
vi.mock("@/lib/realtime/supabase-realtime", () => ({ attachRealtimeChannel }));

import { createFrappClient } from "@repo/api-sdk";
import { FrappClientProvider } from "@repo/hooks";
import { bidVoteTopic } from "@repo/chat-core/change-topics";
import { useBidVoteLive } from "./use-bid-vote-live";

const queryClient = new QueryClient();
const client = createFrappClient({ baseUrl: "http://localhost" });
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>
    <FrappClientProvider client={client} chapterId="c1">
      {children}
    </FrappClientProvider>
  </QueryClientProvider>
);

beforeEach(() => {
  attachRealtimeChannel.mockReset().mockReturnValue(release);
  release.mockReset();
});

describe("useBidVoteLive", () => {
  it("joins the chapter's own topic once, privately, and leaves with the shell", () => {
    const { rerender, unmount } = renderHook(() => useBidVoteLive(true), {
      wrapper,
    });
    rerender();
    expect(attachRealtimeChannel).toHaveBeenCalledTimes(1);
    const [topic, configure, options] = attachRealtimeChannel.mock.calls[0]!;
    expect(topic).toBe(bidVoteTopic("c1"));
    expect(options).toMatchObject({ private: true });
    // The helper keeps the channel it is handed back.
    const channel = { on: vi.fn() };
    expect(configure(channel)).toBe(channel);
    expect(channel.on).toHaveBeenCalled();
    unmount();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("listens to nothing while Recruitment is off", () => {
    renderHook(() => useBidVoteLive(false), { wrapper });
    expect(attachRealtimeChannel).not.toHaveBeenCalled();
  });
});
