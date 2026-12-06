import { emojiImagePath } from "@repo/chat-core/emoji-image";

/**
 * The Noto images drawn inside an element, in order: what a spec checks to
 * prove text went through `EmojiText` (#6735, #6796). Expected values come
 * from `notoPath`, so a newer emoji set changes no spec.
 */
export function emojiSources(root: ParentNode): (string | null)[] {
  return [...root.querySelectorAll("img")].map((img) =>
    img.getAttribute("src"),
  );
}

/** The path Frapp serves an emoji's Noto image at. */
export const notoPath = emojiImagePath;
