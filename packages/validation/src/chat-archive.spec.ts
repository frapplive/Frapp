import { describe, expect, it } from "vitest";
import {
  ARCHIVED_CHANNEL_LINE,
  ARCHIVED_CHANNEL_REFUSAL,
  channelTakesCardAnswers,
} from "./chat-archive";
import { SERVER_MESSAGE_COPY } from "./error-copy";

describe("channelTakesCardAnswers (#5388)", () => {
  it("takes answers in an ordinary channel", () => {
    expect(channelTakesCardAnswers({})).toBe(true);
    expect(channelTakesCardAnswers({ archived_at: null })).toBe(true);
  });

  it("takes none in an archived conversation", () => {
    expect(
      channelTakesCardAnswers({ archived_at: "2026-11-17T00:00:00.000Z" }),
    ).toBe(false);
  });
});

describe("ARCHIVED_CHANNEL_REFUSAL", () => {
  it("reads as the member's line", () => {
    expect(SERVER_MESSAGE_COPY[ARCHIVED_CHANNEL_REFUSAL]).toBe(
      ARCHIVED_CHANNEL_LINE,
    );
  });

  it("keeps the words phone builds in the stores look up", () => {
    expect(ARCHIVED_CHANNEL_REFUSAL).toBe(
      "This conversation is archived because everyone else left. You can still read it, but nothing can be posted or answered in it.",
    );
  });
});
