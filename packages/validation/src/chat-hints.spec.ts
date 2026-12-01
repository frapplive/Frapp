import { describe, expect, it } from "vitest";
import { CHAT_HINT_MAX_LENGTH, chatHintGate } from "./chat-hints";

describe("chatHintGate", () => {
  it.each([
    "@Cabinet reminder we meet tomorrow at 9pm",
    "meeting tonight",
    "can we do Friday?",
    "brotherhood dinner Dec 5",
    "formal is on the 12th of March",
    "dues by 12/5",
    "lets meet at 7",
    "lets meet at 7:30",
    "practice 6 PM",
    "lunch at noon",
    "dinner @ 6",
    "meet @7",
    "next week works",
    // To-dos asked of someone (#6301).
    "@Jordan can you book the bus",
    "can someone grab cups",
    "@Sam please send the slides",
    "need someone to drive",
    "@Jordan don't forget to pay the venue",
  ])("passes %s", (text) => {
    expect(chatHintGate(text)).toBe(true);
  });

  it.each([
    "",
    "lol",
    "that was a great time",
    "we had 9 people show up",
    "at 5 points each",
    "/poll what should we eat",
    "may i ask a question",
    "i sat in the sun",
    "thank you",
    "please no",
    "we need cups",
  ])("rejects %s", (text) => {
    expect(chatHintGate(text)).toBe(false);
  });

  it("rejects a message longer than the limit", () => {
    expect(chatHintGate(`tomorrow ${"a".repeat(CHAT_HINT_MAX_LENGTH)}`)).toBe(
      false,
    );
  });
});
