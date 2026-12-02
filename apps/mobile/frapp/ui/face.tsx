import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";
import { faceInitials } from "@repo/validation";
import { color, opacity, radius, size, text } from "../theme";
import { Symbol, type SymbolName } from "./symbol";

export type FaceSize = "small" | "base" | "medium" | "large";
export type FaceShape = "person" | "thing";

type FaceProps = {
  /** Whose face, or what: read out, and the source of the initials. */
  name: string | null | undefined;
  /** The photo, when there is one. */
  src?: string | null;
  /**
   * The fill and the letters' colour for a person with no photo: what
   * `useMemberDisplayNames().avatarTintFor(userId)` answers, which inside
   * the new tree is the member's stable slot in the `faceTint` tokens.
   */
  tint?: { fill: string; text: string } | null;
  /** A circle is a person; a rounded square is a thing or a place. */
  shape?: FaceShape;
  /** 24, 28, 36 or 40, as web's. */
  size?: FaceSize;
  /** Not around: dimmed. */
  away?: boolean;
  /** A thing's symbol, shown when it has no picture. */
  symbol?: SymbolName;
};

/**
 * A face: the picture of a person or of a thing. The shape is how a row
 * says which it is before it is read: a circle is a person, a rounded
 * square is a file, a folder, a channel, a chapter.
 *
 * A person with no photo shows their initials on their own tint: the first
 * letter of each of the first two words of their name, the same letters on
 * both apps (`faceInitials`). A thing with no picture shows its symbol on a
 * neutral tile. With no name, no photo and no symbol it draws the bare
 * shape: the loading look, never a made-up identity (P2.4).
 *
 * A chapter's mark is not a face's initials: it has its own precedence
 * (logo, short name, letters), read through `resolveChapterMark`.
 */
export function Face({
  name,
  src,
  tint,
  shape = "person",
  size: step = "base",
  away = false,
  symbol,
}: FaceProps) {
  const initials = faceInitials(name);
  const painted = tint && !symbol && !src;
  return (
    <View
      accessible={Boolean(name)}
      accessibilityRole="image"
      accessibilityLabel={name ?? undefined}
      style={[
        styles.face,
        SIZE[step],
        shape === "thing" && styles.thing,
        painted && { backgroundColor: tint.fill },
        away && styles.away,
      ]}
    >
      {src ? (
        <Image
          source={{ uri: src }}
          style={styles.photo}
          contentFit="cover"
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      ) : symbol ? (
        <Symbol
          name={symbol}
          size={step === "small" || step === "base" ? "small" : "regular"}
          tint={color.textMuted}
        />
      ) : initials ? (
        <Text
          style={[LETTERS[step], painted && { color: tint.text }]}
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          {initials}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  face: {
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radius.full,
    backgroundColor: color.fillActive,
  },
  thing: { borderRadius: radius.tile },
  away: { opacity: opacity.away },
  photo: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  small: { width: size.faceSmall, height: size.faceSmall },
  base: { width: size.face, height: size.face },
  medium: { width: size.faceMedium, height: size.faceMedium },
  large: { width: size.faceLarge, height: size.faceLarge },
  lettersSmall: { ...text("caption", "bold"), color: color.textMuted },
  lettersMedium: { ...text("meta", "bold"), color: color.textMuted },
  lettersLarge: { ...text("label", "bold"), color: color.textMuted },
});

const SIZE = {
  small: styles.small,
  base: styles.base,
  medium: styles.medium,
  large: styles.large,
} as const;

const LETTERS = {
  small: styles.lettersSmall,
  base: styles.lettersSmall,
  medium: styles.lettersMedium,
  large: styles.lettersLarge,
} as const;
