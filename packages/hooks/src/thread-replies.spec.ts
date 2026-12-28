import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { spokenReplies, threadReplies } from "./thread-replies";

const thread = (over = {}) => ({
  thread: {
    reply_count: 3,
    last_reply_at: new Date(2026, 11, 28, 16, 0).toISOString(),
    recent_sender_ids: ["a", "b", "c", "d"],
    ...over,
  },
});

describe("the line under a message that started a thread", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 28, 18, 0));
  });
  afterEach(() => vi.useRealTimers());

  it("says how many replies there are, when the last came, and from whom", () => {
    const said = threadReplies(thread());
    expect(said).toMatchObject({
      count: 3,
      words: "3 replies",
      senders: ["a", "b", "c"],
    });
    expect(said!.last).toBe("Last reply at 4:00 PM");
    expect(spokenReplies(said!)).toBe(`3 replies, ${said!.last}`);
  });

  it("leaves the time out when there is none", () => {
    const said = threadReplies(thread({ reply_count: 1, last_reply_at: null }));
    expect(said).toMatchObject({ words: "1 reply", last: null });
    expect(spokenReplies(said!)).toBe("1 reply");
  });

  it("is nothing while nobody has answered", () => {
    expect(threadReplies({})).toBeNull();
    expect(threadReplies(thread({ reply_count: 0 }))).toBeNull();
  });
});
