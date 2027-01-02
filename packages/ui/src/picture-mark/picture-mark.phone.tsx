import { StyleSheet, Text, View } from "react-native";
import { phoneLook } from "../look/phone";
import { pictureMarkLook } from "./picture-mark.look";
import type { PictureMarkProps } from "./picture-mark.model";

const ui = phoneLook(pictureMarkLook);

/**
 * A word on a picture's corner. The picture says the same itself where it
 * should be read out.
 */
export function PictureMark({ says, words, covered }: PictureMarkProps) {
  const over = covered ? "cover" : undefined;
  const written = ui("words", { says });
  return (
    <View
      {...ui("frame", { says, over })}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text {...written} style={[written.style, styles.figures]}>
        {words}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  figures: { fontVariant: ["tabular-nums"] },
});
