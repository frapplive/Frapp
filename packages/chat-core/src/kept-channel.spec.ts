import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isKeptChannelDue, noteNewestRead, watchChannel } from "./kept-channel";
import { chatMessagesKey } from "./types";

const MINUTE = 60_000;

describe("a kept channel's next read (#7607)", () => {
  let queryClient: QueryClient;
  const due = () => isKeptChannelDue(queryClient, "c1");

  beforeEach(() => {
    vi.useFakeTimers();
    queryClient = new QueryClient({
      defaultOptions: { queries: { gcTime: Infinity } },
    });
    queryClient.setQueryData(chatMessagesKey("c1"), { byId: {} });
  });
  afterEach(() => vi.useRealTimers());

  it("falls due ten minutes after it was left, not while it is shown", () => {
    const leave = watchChannel(queryClient, "c1");
    noteNewestRead(queryClient, "c1");
    vi.advanceTimersByTime(60 * MINUTE);
    expect(due()).toBe(false);
    leave();
    vi.advanceTimersByTime(9 * MINUTE);
    expect(due()).toBe(false);
    vi.advanceTimersByTime(2 * MINUTE);
    expect(due()).toBe(true);
  });

  it("isn't put off by short visits that read nothing", () => {
    const leave = watchChannel(queryClient, "c1");
    noteNewestRead(queryClient, "c1");
    leave();
    vi.advanceTimersByTime(6 * MINUTE);
    watchChannel(queryClient, "c1")();
    vi.advanceTimersByTime(6 * MINUTE);
    expect(due()).toBe(true);
  });

  it("counts from the read when it lands after the channel was left", () => {
    watchChannel(queryClient, "c1")();
    vi.advanceTimersByTime(20 * MINUTE);
    noteNewestRead(queryClient, "c1");
    expect(due()).toBe(false);
    vi.advanceTimersByTime(11 * MINUTE);
    expect(due()).toBe(true);
  });

  it("counts from when a copy off the device was saved, and never without a copy", () => {
    queryClient.setQueryData(
      chatMessagesKey("c1"),
      { byId: {} },
      { updatedAt: Date.now() - 20 * MINUTE },
    );
    expect(due()).toBe(true);
    queryClient.clear();
    expect(due()).toBe(false);
  });
});
