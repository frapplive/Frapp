import { describe, expect, it } from "vitest";
import {
  ARCHIVED_CHANNEL_REFUSAL,
  channelTakesCardAnswers,
} from "./chat-archive";
import { SERVER_MESSAGE_COPY } from "./error-copy";

describe("channelTakesCardAnswers (#5388)", () => {
  it("takes answers in an ordinary channel", () => {
    expect(channelTakesCardAnswers({})).toBe(true);
    expect(
      channelTakesCardAnswers({ is_audit_log: false, archived_at: null }),
    ).toBe(true);
  });

  it("takes none in an archived conversation or the audit log", () => {
    expect(
      channelTakesCardAnswers({ archived_at: "2026-11-17T00:00:00.000Z" }),
    ).toBe(false);
    expect(channelTakesCardAnswers({ is_audit_log: true })).toBe(false);
  });
});

describe("ARCHIVED_CHANNEL_REFUSAL", () => {
  it("has member copy keyed on the sentence the API throws", () => {
    expect(SERVER_MESSAGE_COPY[ARCHIVED_CHANNEL_REFUSAL]).toBe(
      ARCHIVED_CHANNEL_REFUSAL,
    );
  });
});
