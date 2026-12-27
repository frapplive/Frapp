import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Text as SvgText } from "react-native-svg";
import { chapterMarkFor, markLetterPlace } from "@repo/hooks/chapter-identity";
import { paper, plateOf } from "@repo/theme/paper";
import { color, font, radius, size, space, text } from "@repo/theme/phone";
import { useAccent } from "@repo/ui/phone/around";

/**
 * The chapter's mark: its own picture, or its letters on the chapter's
 * colour (`chapterMarkFor`, the rule web's mark reads, so a chapter that
 * hides its letters hides them here too). Decorative: the name beside it is
 * what a screen reader says.
 */
export function ChapterMark({
  name,
  logoUrl,
  branding,
  text: letters,
  tone = "accent",
  on,
  size: step = "base",
}: {
  name: string | null | undefined;
  logoUrl?: string | null;
  branding?: Record<string, unknown> | null;
  /**
   * The letters, where the caller already has the chapter's resolved text
   * mark (a council's list: `mark_text`) rather than its branding, as
   * web's `text`.
   */
  text?: string | null;
  /**
   * `accent`: the space's own mark, on its colour. `neutral`: another
   * chapter's, listed in this space (a council's Chapters, #6071), on the
   * neutral tile a thing's face sits on, as web's `tone`: the space's
   * colour marks only its own mark and what is selected.
   */
  tone?: "accent" | "neutral";
  /** It stands on a plate of this color, where its own tile would be lost. */
  on?: string;
  /**
   * `base` (30) in a row, `wide` (44 by 30 at least) for another chapter's
   * in a list, its letters never cut, as web's, `house` (40, web's `large`) in the house of
   * rooms' gable (#6559), `large` (56) on a page of its own. `fill`:
   * whatever holds it says its size and its corners (a code to scan), and its
   * letters grow with it.
   */
  size?: "base" | "wide" | "house" | "large" | "fill";
}) {
  const accent = useAccent();
  const mark = chapterMarkFor({ name, logo_url: logoUrl, branding });
  const plate = on ? plateOf(on) : null;
  const tile = plate
    ? plate.ink === "dark"
      ? paper.ink
      : paper.inkLight
    : tone === "neutral"
      ? color.fillActive
      : accent.primary;
  const tint =
    plate?.stub ?? (tone === "neutral" ? color.text : accent.onPrimary);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.mark,
        step === "large" && styles.large,
        step === "house" && styles.house,
        step === "wide" && styles.wide,
        step === "fill" && styles.fill,
        { backgroundColor: tile },
      ]}
    >
      {mark.logoUrl ? (
        <Image source={{ uri: mark.logoUrl }} style={styles.picture} />
      ) : step === "fill" ? (
        <FilledLetters letters={letters ?? mark.text} tint={tint} />
      ) : (
        <Text
          style={[
            step === "large"
              ? styles.lettersLarge
              : step === "house"
                ? styles.lettersHouse
                : step === "wide"
                  ? styles.lettersWide
                  : styles.letters,
            { color: tint },
          ]}
          numberOfLines={1}
        >
          {letters ?? mark.text}
        </Text>
      )}
    </View>
  );
}

/** A square to set letters in, a hundred across. */
const ACROSS = 100;

/** Letters set in shares of the mark, for one of no fixed size. */
function FilledLetters({ letters, tint }: { letters: string; tint: string }) {
  const { size, x, y } = markLetterPlace(letters, ACROSS);
  return (
    <Svg viewBox={`0 0 ${ACROSS} ${ACROSS}`} style={styles.picture}>
      <SvgText
        x={x}
        y={y}
        fontSize={size}
        fontFamily={font.bold}
        textAnchor="middle"
        fill={tint}
      >
        {letters}
      </SvgText>
    </Svg>
  );
}

const styles = StyleSheet.create({
  mark: {
    width: size.mark,
    height: size.mark,
    borderRadius: radius.tile,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  large: {
    width: size.markLarge,
    height: size.markLarge,
    borderRadius: radius.group,
  },
  house: {
    width: size.faceLarge,
    height: size.faceLarge,
  },
  // It grows with its letters: a longer short name, or larger system text.
  wide: {
    width: "auto",
    height: "auto",
    minWidth: size.markWide,
    minHeight: size.mark,
    paddingHorizontal: space[1],
  },
  fill: { width: "100%", height: "100%", borderRadius: 0 },
  picture: { width: "100%", height: "100%" },
  letters: { ...text("label", "bold") },
  lettersWide: { ...text("meta", "bold") },
  lettersLarge: { ...text("heading", "bold") },
  lettersHouse: { ...text("body", "bold") },
});
