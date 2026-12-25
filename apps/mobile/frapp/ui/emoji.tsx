import { Fragment, useState, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { emojiImagePath, splitEmoji } from "@repo/chat-core/emoji-image";
import { type as typeRoles, type TypeRoleName } from "@repo/theme/tokens";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { emoji as emojiSize } from "@repo/theme/phone";

/**
 * One emoji on the phone, drawn as Google's Noto image so it looks the same
 * as on web and on every other device (#6735): the phone's twin of web's
 * `frapp/ui/emoji.tsx`. Which characters are an emoji, and which image
 * draws each, are `@repo/chat-core/emoji-image`'s rules, the ones web draws
 * with.
 *
 * The images are not shipped in the app (3,786 files, about 21 MB). Each is
 * fetched once from Frapp's own web address, where web serves them
 * `immutable`, and kept on the phone's disk from then on. An image that
 * can't load (an emoji newer than the set, or one never seen before while
 * offline) leaves the system's own glyph in its place; while it loads its
 * place is empty, so no row flickers from one drawing to the other.
 *
 * **Drawn inside a `Text`.** The image is an inline view of the line, and
 * the fallback is the emoji's characters, so both need a `Text` around
 * them. React Native has no em, so the caller names the type role its text
 * is set in. The image is not an accessibility element: what surrounds it
 * names itself with the real characters (a row's label, a title's).
 */

/** Where an emoji's image is fetched from: the web app's own address. */
export function emojiImageUrl(emoji: string): string {
  return `${webAppOrigin()}${emojiImagePath(emoji)}`;
}

export function Emoji({
  emoji,
  role = "body",
}: {
  emoji: string;
  /** The type role of the text this emoji sits in. */
  role?: TypeRoleName;
}) {
  // The text around it grows with the system's text size; so does this.
  // Android 14 and later grow large type by less than this one multiplier,
  // so at the largest text sizes an emoji in a big title can outgrow its
  // letters there: not seen on a device yet (#6735's pull request asks).
  const { fontScale } = useWindowDimensions();
  // Which emoji failed, not whether: a row that is reused for another emoji
  // (an edited message) tries that one's image afresh.
  const [failedFor, setFailedFor] = useState<string | null>(null);
  if (failedFor === emoji) return <>{emoji}</>;
  const letters = typeRoles[role].size * fontScale;
  const side = letters * emojiSize.inText;
  return (
    <Image
      source={emojiImageUrl(emoji)}
      // Kept in memory for a list that draws one emoji many times, and on
      // disk for the next launch and for offline.
      cachePolicy="memory-disk"
      recyclingKey={emoji}
      contentFit="contain"
      accessible={false}
      onError={() => setFailedFor(emoji)}
      style={[
        styles.image,
        {
          width: side,
          height: side,
          // An inline view sits on the line's baseline. Web sets the box's
          // foot at the letters' descent (`align-text-bottom`); the share
          // by which the image is larger than its letters is about that
          // descent, so dropping it by that share lands in the same place.
          transform: [{ translateY: side - letters }],
        },
      ]}
    />
  );
}

/**
 * Text with each emoji in it drawn as its image (`splitEmoji`), for the
 * inside of a `Text` set in `role`. Text without one comes back as the
 * string it was, so a shared component that draws every title through this
 * (a row, a screen's header) draws a plain title exactly as before.
 */
export function emojiText(words: string, role?: TypeRoleName): ReactNode {
  const parts = splitEmoji(words);
  if (!parts.some((part) => part.kind === "emoji")) return words;
  return parts.map((part, index) =>
    part.kind === "text" ? (
      <Fragment key={index}>{part.text}</Fragment>
    ) : (
      <Emoji key={index} emoji={part.emoji} role={role} />
    ),
  );
}

const styles = StyleSheet.create({
  // Never squeezed by a title that truncates beside it.
  image: { flexShrink: 0 },
});
