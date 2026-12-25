import { Image } from "expo-image";
import { Children, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { faceInitials, faceLabel } from "@repo/validation";
import { color, opacity, radius, size, space, text } from "@repo/theme/phone";
import { Symbol, type SymbolName } from "./symbol";

export type FaceSize =
  | "tiny"
  | "small"
  | "base"
  | "medium"
  | "large"
  | "strip"
  | "card"
  | "stage"
  | "portrait";
type FaceShape = "person" | "thing" | "notice";

type FaceProps = {
  /** Whose face, or what: read out, and the source of the initials. */
  name: string | null | undefined;
  /** The photo, when there is one. */
  /** A photo's address, or a bundled image (Frapp's crest, `require`). */
  src?: string | number | null;
  /**
   * The fill and the letters' (or the symbol's) colour with no photo: what
   * `useMemberDisplayNames().avatarTintFor(userId)` answers, which inside
   * the new tree is the member's stable slot in the `faceTint` tokens.
   */
  tint?: { fill: string; text: string } | null;
  /**
   * A circle is a person; a rounded square is a thing or a place; a notice
   * is a thing drawn round, a notification no person is behind (R10Phones).
   */
  shape?: FaceShape;
  /**
   * 16, 24, 28, 36 or 40, as web's (`tiny`, in a reply's quote, draws the
   * photo or the tint and no letters, #8205); `strip`, 56, is a person in the
   * row of them atop Chat (#9142); `card`, 64, is the face a member's profile
   * card leads with, over its band (Paul, 2026-12-17); `stage`, 84, stands
   * over the one name a vote is on (#7674); `portrait`, 128, is
   * the page's subject: your photo atop your own Profile when it has no
   * poster (Paul, 2026-12-14).
   */
  size?: FaceSize;
  /**
   * The word for a person who is not around ("Idle", "Offline", from
   * `awayWordFor`); none means they are. The fill and the photo fade, the
   * letters stay at full strength (#6680), and the word joins the name.
   */
  away?: string | null;
  /**
   * A thing's symbol, shown when it has no picture; or a person's, in their
   * tint, for someone whose name isn't said.
   */
  symbol?: SymbolName;
  /** The symbol's colour (a role's own); the tint's, else muted. */
  symbolTint?: string | null;
  /**
   * The kind's mark or symbol on the face's lower right (R10Phones' `.kb2`),
   * drawn outside the face's clip and ringed in `pane`, the surface a
   * group's rows sit on. Its sizes are web's: a `count` round, its ring inside.
   * Decorative: the row says the kind in words.
   */
  badge?: ReactNode;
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
 * shape: the loading look, never a made-up identity.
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
  away = null,
  symbol,
  symbolTint,
  badge,
}: FaceProps) {
  const initials = faceInitials(name);
  const painted = tint && !src && (!symbol || shape === "person");
  const fill = painted ? tint.fill : color.fillActive;
  const face = (
    <View
      accessible={Boolean(name)}
      accessibilityRole="image"
      accessibilityLabel={faceLabel(name, away)}
      style={[
        styles.face,
        SIZE[step],
        shape === "thing" && styles.thing,
        !away && { backgroundColor: fill },
      ]}
    >
      {away ? (
        // Away fades the picture, never the letters: a faded face took the
        // initials under 3.5:1 (#6680).
        <View
          testID="face-fill"
          style={[styles.photo, styles.away, { backgroundColor: fill }]}
        />
      ) : null}
      {src ? (
        <Image
          source={typeof src === "string" ? { uri: src } : src}
          style={[styles.photo, away && styles.away]}
          contentFit="cover"
          accessibilityElementsHidden
          importantForAccessibility="no"
        />
      ) : symbol ? (
        <Symbol
          name={symbol}
          size={step === "small" || step === "base" ? "small" : "regular"}
          tint={symbolTint ?? (painted ? tint.text : color.textMuted)}
        />
      ) : initials && step !== "tiny" ? (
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
  if (!badge) return face;
  return (
    <View style={styles.badged}>
      {face}
      <View
        testID="face-badge"
        style={styles.badge}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {typeof badge === "string" ? (
          <Text style={styles.badgeMark}>{badge}</Text>
        ) : (
          badge
        )}
      </View>
    </View>
  );
}

/**
 * Faces side by side, each over the last: who has a task for several, at a
 * row's end (R2Tasks, R3EventPast), as web's `FaceStack`. Pass small
 * `Face`s. `ringed` puts the ground round each, so they stand off a photo.
 */
export function FaceStack({
  ringed = false,
  children,
}: {
  ringed?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={styles.stack}>
      {Children.toArray(children).map((face, index) => (
        <View
          key={index}
          style={[index > 0 && styles.stacked, ringed && styles.ringed]}
        >
          {face}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { flexDirection: "row" },
  stacked: { marginLeft: -space[1] },
  ringed: {
    borderWidth: space[0.5],
    borderRadius: radius.full,
    borderColor: color.ground,
  },
  face: {
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radius.full,
  },
  thing: { borderRadius: radius.tile },
  badged: { flexShrink: 0 },
  badge: {
    position: "absolute",
    width: size.count,
    height: size.count,
    alignItems: "center",
    justifyContent: "center",
    right: -space[1],
    bottom: -space[1],
    borderRadius: radius.full,
    borderWidth: space[0.5],
    borderColor: color.pane,
    backgroundColor: color.faceBadge,
  },
  badgeMark: { ...text("caption", "bold"), color: color.text },
  away: { opacity: opacity.away },
  photo: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  tiny: { width: size.faceTiny, height: size.faceTiny },
  small: { width: size.faceSmall, height: size.faceSmall },
  base: { width: size.face, height: size.face },
  medium: { width: size.faceMedium, height: size.faceMedium },
  large: { width: size.faceLarge, height: size.faceLarge },
  strip: { width: size.faceStrip, height: size.faceStrip },
  card: { width: size.faceCard, height: size.faceCard },
  stage: { width: size.faceStage, height: size.faceStage },
  portrait: { width: size.facePortrait, height: size.facePortrait },
  lettersSmall: { ...text("caption", "bold"), color: color.textMuted },
  lettersMedium: { ...text("meta", "bold"), color: color.textMuted },
  lettersLarge: { ...text("label", "bold"), color: color.textMuted },
  lettersStrip: { ...text("title", "semibold"), color: color.textMuted },
  lettersCard: { ...text("displaySmall"), color: color.textMuted },
  lettersStage: { ...text("display", "bold"), color: color.textMuted },
  lettersPortrait: { ...text("displayLarge"), color: color.textMuted },
});

const SIZE = {
  tiny: styles.tiny,
  small: styles.small,
  base: styles.base,
  medium: styles.medium,
  large: styles.large,
  strip: styles.strip,
  card: styles.card,
  stage: styles.stage,
  portrait: styles.portrait,
} as const;

const LETTERS = {
  // Never drawn: a tiny face shows its tint alone.
  tiny: styles.lettersSmall,
  small: styles.lettersSmall,
  base: styles.lettersSmall,
  medium: styles.lettersMedium,
  large: styles.lettersLarge,
  strip: styles.lettersStrip,
  card: styles.lettersCard,
  stage: styles.lettersStage,
  portrait: styles.lettersPortrait,
} as const;
