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
  size?: "base" | "large";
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
        { backgroundColor: accent.primary },
      ]}
    >
      {mark.logoUrl ? (
        <Image source={{ uri: mark.logoUrl }} style={styles.picture} />
      ) : (
        <Text
          style={[
            step === "large" ? styles.lettersLarge : styles.letters,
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
  picture: { width: "100%", height: "100%" },
  letters: { ...text("label", "bold") },
  lettersLarge: { ...text("heading", "bold") },
});
