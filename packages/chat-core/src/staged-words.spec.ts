import { describe, expect, it, vi } from "vitest";
import { draftWithWords, receiveStagedWords, stageWords } from "./staged-words";

const LINK = "https://example.com/a";

describe("words on their way to the conversation picked (#8555)", () => {
  it("are handed over once, as that conversation's box opens", () => {
    stageWords("c1", LINK);
    const receive = vi.fn();
    receiveStagedWords("c1", receive)();
    receiveStagedWords("c1", receive)();
    expect(receive).toHaveBeenCalledExactlyOnceWith(LINK);
  });

  it("go straight into a box that is already open", () => {
    const receive = vi.fn();
    const close = receiveStagedWords("c1", receive);
    stageWords("c1", LINK);
    expect(receive).toHaveBeenCalledExactlyOnceWith(LINK);
    close();
    // Taken already, so opening it again finds nothing.
    receiveStagedWords("c1", receive)();
    expect(receive).toHaveBeenCalledTimes(1);
  });

  it("are dropped when another conversation opens first", () => {
    stageWords("c1", LINK);
    const receive = vi.fn();
    receiveStagedWords("c2", receive)();
    receiveStagedWords("c1", receive)();
    expect(receive).not.toHaveBeenCalled();
  });

  it("keep waiting for the one picked while another stays open", () => {
    const other = vi.fn();
    const closeOther = receiveStagedWords("c2", other);
    stageWords("c1", LINK);
    const receive = vi.fn();
    receiveStagedWords("c1", receive)();
    expect(receive).toHaveBeenCalledExactlyOnceWith(LINK);
    expect(other).not.toHaveBeenCalled();
    closeOther();
  });
});

describe("draftWithWords", () => {
  it("goes after what is written, a space between", () => {
    expect(draftWithWords("", LINK)).toBe(LINK);
    expect(draftWithWords("see", LINK)).toBe(`see ${LINK}`);
    expect(draftWithWords("see\n", LINK)).toBe(`see\n${LINK}`);
  });
});
