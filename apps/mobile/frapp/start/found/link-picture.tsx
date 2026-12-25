import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { linkPicture } from "@repo/house-scene/link-picture";
import type { HouseView } from "@repo/house-scene/view";
import { text } from "@repo/theme/phone";

/**
 * The top of the chapter's own house, with its letters on the flag, as the
 * link's picture shows it. It fills what the card gives it, from the top.
 */
export function LinkPicture({
  house: { accent, letters },
}: {
  house: Pick<HouseView, "accent" | "letters">;
}) {
  const drawn = useMemo(
    () => linkPicture({ accent, letters }),
    [accent, letters],
  );
  const { width, height } = drawn;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.frame}
    >
      {drawn.paint.map(({ box, colour }) => (
        <View
          key={box.top}
          style={[styles.part, box, { backgroundColor: colour }]}
        />
      ))}
      <Image
        source={drawn.picture}
        style={[styles.part, styles.corner, { width, height }]}
      />
      {drawn.letters.map(({ box, colour, text: letters }) => (
        <Text
          key={box.top}
          allowFontScaling={false}
          numberOfLines={1}
          style={[
            styles.part,
            styles.letters,
            box,
            { color: colour, fontSize: box.height, lineHeight: box.height },
          ]}
        >
          {letters}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { ...StyleSheet.absoluteFill, overflow: "hidden" },
  part: { position: "absolute" },
  corner: { left: 0, top: 0 },
  letters: { ...text("small", "bold"), textAlign: "center" },
});
