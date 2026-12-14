import { describe, expect, it } from "vitest";
import { showAllLabel, UNREAD_JUMP_WORDS } from "./chat-view-words";

/** The channel list's counted words, read by web's sidebar and the phone (#6671). */
describe("the channel list's counted words", () => {
  it("says what is unread further down, and how to see everything again", () => {
    expect(UNREAD_JUMP_WORDS).toEqual({
      above: "Unread above",
      below: "Unread below",
    });
    expect(showAllLabel(61)).toBe("Show all 61");
  });
});
