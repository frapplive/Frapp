/**
 * Emoji in a message's words, marked for drawing as Noto's images (#6735).
 * Web's new chat and the phone's read this one step, so the two agree on
 * which characters in a body are drawn as an image and which stay as typed.
 */

import { splitEmoji } from "./emoji-image";
import type { HastNode } from "./markdown-flow";

/**
 * The element an emoji in the words becomes, for a client's `Emoji` to draw.
 * Raw HTML is never parsed, so only `rehypeEmojiImages` makes one; a renderer
 * allows it beside `MESSAGE_RENDER_ELEMENTS`.
 */
export const MESSAGE_EMOJI_ELEMENT = "span";

/** The emoji a `MESSAGE_EMOJI_ELEMENT` holds, or `null` for any other node. */
export function emojiOf(node: HastNode | undefined): string | null {
  const emoji = node?.properties?.dataEmoji;
  return typeof emoji === "string" ? emoji : null;
}

/**
 * Each emoji in the words, outside code, becomes a `MESSAGE_EMOJI_ELEMENT`
 * holding it, so the characters are still the element's text. Runs after the
 * layout (`layOutMessageBody`), so the shared layout reads the words as
 * every other client does.
 */
export function rehypeEmojiImages() {
  const mark = (node: HastNode): void => {
    if (!node.children) return;
    // A code block is a `pre` on a client that draws it from its text, and a
    // `code` on one that draws the element inside it.
    if (
      node.type === "element" &&
      (node.tagName === "code" || node.tagName === "pre")
    ) {
      return;
    }
    node.children = node.children.flatMap((child): HastNode[] => {
      if (child.type !== "text" || !child.value) {
        mark(child);
        return [child];
      }
      const parts = splitEmoji(child.value);
      if (!parts.some((part) => part.kind === "emoji")) return [child];
      return parts.map((part) =>
        part.kind === "text"
          ? { type: "text", value: part.text }
          : {
              type: "element",
              tagName: MESSAGE_EMOJI_ELEMENT,
              properties: { dataEmoji: part.emoji },
              children: [{ type: "text", value: part.emoji }],
            },
      );
    });
  };
  return mark;
}
