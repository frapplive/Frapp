import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { chatQuietSince, isChatFeedUp, resetChatFeed } from "./chat-feed";
import { trackChatFeed } from "./chat-activity";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  resetChatFeed();
});

const message = (channelId: string, senderId: string | null) =>
  trackChatFeed({ type: "message", channelId, senderId }, "me");

it("keeps what the feed can vouch for: up, down, and what arrived where (#8804)", () => {
  expect(isChatFeedUp()).toBe(false);
  trackChatFeed({ type: "joined" }, "me");
  expect(isChatFeedUp()).toBe(true);
  vi.advanceTimersByTime(1_000);
  const since = Date.now();
  vi.advanceTimersByTime(1_000);

  // Your own message is nothing to read; anyone else's, or a system line, is.
  message("mine", "me");
  message("theirs", "you");
  message("system", null);
  expect(chatQuietSince("mine", since)).toBe(true);
  expect(chatQuietSince("theirs", since)).toBe(false);
  expect(chatQuietSince("system", since)).toBe(false);

  trackChatFeed({ type: "dropped" }, "me");
  expect(isChatFeedUp()).toBe(false);
  expect(chatQuietSince("mine", since)).toBe(false);
  // Back, but it can't speak for the gap.
  trackChatFeed({ type: "resync" }, "me");
  expect(isChatFeedUp()).toBe(true);
  expect(chatQuietSince("mine", since)).toBe(false);
  expect(chatQuietSince("mine", Date.now())).toBe(true);
});
