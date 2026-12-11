import { Image } from "expo-image";
import { StyleSheet, Text, View } from "react-native";
import { chapterMarkFor } from "@repo/hooks/chapter-identity";
import { radius, size, text } from "../theme";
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
  size: step = "base",
}: {
  name: string | null | undefined;
  logoUrl?: string | null;
  branding?: Record<string, unknown> | null;
  /**
   * `base` (30) in a row, `house` (40, web's `large`) in the house of
   * rooms' gable (#6559), `large` (56) on a page of its own.
   */
  size?: "base" | "house" | "large";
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
        { backgroundColor: accent.primary },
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
                : styles.letters,
            { color: accent.onPrimary },
          ]}
          numberOfLines={1}
        >
          {mark.text}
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
  picture: { width: "100%", height: "100%" },
  letters: { ...text("label", "bold") },
  lettersLarge: { ...text("heading", "bold") },
  lettersHouse: { ...text("body", "bold") },
});
