import { emojiImagePath } from "@repo/chat-core/emoji-image";
import { PRODUCTION_APP_ORIGIN } from "@repo/validation";

/** Where a drawn emoji's picture is fetched from, in a spec with no web app named. */
export const emojiImageUrl = (emoji: string) =>
  `${PRODUCTION_APP_ORIGIN}${emojiImagePath(emoji)}`;
