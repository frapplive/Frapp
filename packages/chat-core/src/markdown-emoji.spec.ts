import { describe, expect, it } from "vitest";
import {
  MESSAGE_EMOJI_ELEMENT,
  emojiOf,
  rehypeEmojiImages,
} from "./markdown-emoji";
import { textOf, type HastNode } from "./markdown-flow";

const text = (value: string): HastNode => ({ type: "text", value });
const element = (tagName: string, children: HastNode[]): HastNode => ({
  type: "element",
  tagName,
  properties: {},
  children,
});

describe("rehypeEmojiImages", () => {
  it("marks each emoji in the words and keeps the words", () => {
    const root: HastNode = {
      type: "root",
      children: [text("go 🎉 team"), element("strong", [text("👍🏽")])],
    };
    rehypeEmojiImages()(root);
    expect(root.children?.map((node) => emojiOf(node))).toEqual([
      null,
      "🎉",
      null,
      null,
    ]);
    expect(root.children?.[1]?.tagName).toBe(MESSAGE_EMOJI_ELEMENT);
    expect(emojiOf(root.children?.[3]?.children?.[0])).toBe("👍🏽");
    expect(textOf(root)).toBe("go 🎉 team👍🏽");
  });

  it("leaves code as typed, inline or a block", () => {
    const root: HastNode = {
      type: "root",
      children: [
        element("code", [text("🎉")]),
        element("pre", [element("code", [text("👍")])]),
      ],
    };
    const before = JSON.stringify(root);
    rehypeEmojiImages()(root);
    expect(JSON.stringify(root)).toBe(before);
  });

  it("leaves a letter-like pictograph as text", () => {
    const root: HastNode = { type: "root", children: [text("© Frapp")] };
    rehypeEmojiImages()(root);
    expect(root.children).toEqual([text("© Frapp")]);
  });
});
