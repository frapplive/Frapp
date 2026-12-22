import { describe, expect, it } from "vitest";
import {
  ASK_MENTION_NAME,
  ASK_POST_COPY,
  COMPOSER_WORDS,
} from "@repo/validation";
import { composerQuote } from "./composer-quote";

describe("what the composer says about the message in its box (#8755)", () => {
  it("names who a reply answers, drawn as the sent quote will be, over their line", () => {
    const author = {
      src: null,
      tint: { fill: "#4a1f2e", text: "#f0739a" },
      roleColor: "#f0739a",
    };
    expect(
      composerQuote({
        kind: "reply",
        messageId: "m1",
        name: "Maya Kim",
        text: "Rides leave at six",
        author,
      }),
    ).toEqual({
      lead: COMPOSER_WORDS.replyingTo,
      name: "Maya Kim",
      author,
      line: "Rides leave at six",
      remove: COMPOSER_WORDS.stopReplying,
    });
  });

  it("says only that an edit is one, since its words are in the field", () => {
    expect(
      composerQuote({ kind: "edit", messageId: "m1", text: "Rides at six" }),
    ).toEqual({
      lead: COMPOSER_WORDS.editing,
      name: null,
      author: null,
      line: null,
      remove: COMPOSER_WORDS.stopEditing,
    });
  });

  it("names a forward's author only when it can", () => {
    const forward = {
      kind: "forward" as const,
      messageId: "m1",
      text: "Rides leave at six",
    };
    expect(composerQuote({ ...forward, name: "Maya Kim" })).toMatchObject({
      lead: COMPOSER_WORDS.forwardingFrom,
      name: "Maya Kim",
      line: "Rides leave at six",
      remove: COMPOSER_WORDS.stopForwarding,
    });
    expect(composerQuote({ ...forward, name: null })).toMatchObject({
      lead: COMPOSER_WORDS.forwarding,
      name: null,
    });
  });

  it("puts the question over the answer about to be posted", () => {
    expect(
      composerQuote({
        kind: "ask",
        turnId: "t1",
        question: "When is Family Weekend?",
        text: "October 9 to 11",
      }),
    ).toMatchObject({
      lead: `${ASK_MENTION_NAME} ·`,
      name: "When is Family Weekend?",
      line: "October 9 to 11",
      remove: ASK_POST_COPY.cancel,
    });
  });
});
