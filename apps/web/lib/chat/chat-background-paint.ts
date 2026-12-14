import type { CSSProperties } from "react";
import {
  chatBackgroundCss,
  chatBackgroundSnowTile,
} from "@repo/chat-core/chat-background-css";
import {
  CHAT_BACKGROUND_PAINTS,
  type ChatBackgroundBuiltInKey,
} from "@repo/theme/chat-backgrounds";

/**
 * A chat background's paint as CSS (#3973), in the legacy look: the shared
 * builder (`@repo/chat-core/chat-background-css`, which the new look's
 * conversation also draws with) over `@repo/theme/chat-backgrounds`, so web
 * and the phone draw one paint. The thread behind a channel's messages
 * (`components/chat/chat-background.tsx`) and the background picker
 * (`components/chat/chat-background-picker.tsx`) both draw with it, so a
 * swatch is what members see.
 */

/** Snow's tile as a CSS image. */
export const snowTile = chatBackgroundSnowTile;

/**
 * The paint as CSS. `snow: false` leaves the snow out, for the thread, which
 * draws it as its own moving layer; a swatch keeps it, still.
 */
export function paintStyle(
  key: ChatBackgroundBuiltInKey,
  letters: string,
  options: { snow?: boolean } = {},
): CSSProperties {
  return chatBackgroundCss(CHAT_BACKGROUND_PAINTS[key], letters, options);
}
