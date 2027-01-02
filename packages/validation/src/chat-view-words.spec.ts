import { describe, expect, it } from "vitest";
import {
  MESSAGE_WORDS,
  showAllLabel,
  UNREAD_JUMP_WORDS,
} from "./chat-view-words";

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

describe("a photo's place among the others", () => {
  it("reads the same over the viewer, on a thumbnail and on a video's", () => {
    expect(MESSAGE_WORDS.photoPlace(2, 3)).toBe("2 of 3");
    expect(MESSAGE_WORDS.showPhoto(2, 3)).toBe("Photo 2 of 3");
    expect(MESSAGE_WORDS.showVideo(2, 3)).toBe("Video 2 of 3");
  });

  it("groups the figures of an album of thousands", () => {
    expect(MESSAGE_WORDS.photoPlace(4, 2432)).toBe("4 of 2,432");
    expect(MESSAGE_WORDS.showPhoto(1200, 2432)).toBe("Photo 1,200 of 2,432");
  });
});

describe("what came with a message, for a screen reader", () => {
  it("counts photos and videos apart, then the files", () => {
    expect(MESSAGE_WORDS.attached(1, 0)).toBe("Photo");
    expect(MESSAGE_WORDS.attached(0, 0, 1)).toBe("Video");
    expect(MESSAGE_WORDS.attached(3, 2, 2)).toBe("3 photos, 2 videos, 2 files");
    expect(MESSAGE_WORDS.attached(0, ["minutes.pdf"], 1)).toBe(
      "Video, minutes.pdf",
    );
  });
});
