import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";
import { chapterMarkFor } from "@repo/hooks/chapter-identity";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { useAccent } from "../ui/provider";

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
  /**
   * `base` (30) in a row, `wide` (44 by 30 at least) for another chapter's
   * in a list, its letters never cut, as web's, `house` (40, web's `large`) in the house of
   * rooms' gable (#6559), `large` (56) on a page of its own.
   */
  size?: "base" | "wide" | "house" | "large";
}) {
  const accent = useAccent();
  const mark = chapterMarkFor({ name, logo_url: logoUrl, branding });
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.mark,
        step === "large" && styles.large,
        step === "house" && styles.house,
        step === "wide" && styles.wide,
        {
          backgroundColor:
            tone === "neutral" ? color.fillActive : accent.primary,
        },
      ]}
    >
      {mark.logoUrl ? (
        <Image source={{ uri: mark.logoUrl }} style={styles.picture} />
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
            { color: tone === "neutral" ? color.text : accent.onPrimary },
          ]}
          numberOfLines={1}
        >
          {letters ?? mark.text}
        </Text>
      )}
    </View>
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
    width: size.quickAction,
    height: size.quickAction,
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
  picture: { width: "100%", height: "100%" },
  letters: { ...text("label", "bold") },
  lettersWide: { ...text("meta", "bold") },
  lettersLarge: { ...text("heading", "bold") },
  lettersHouse: { ...text("body", "bold") },
});
