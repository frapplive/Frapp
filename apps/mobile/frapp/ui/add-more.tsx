import { Pressable, StyleSheet } from "react-native";
import { opacity, size, space } from "@repo/theme/phone";
import { Adding } from "@repo/ui/phone/adding";
import { pressTag } from "@repo/ui/phone/press-name";

/** What adds one more to a list being written, under it: "+ Add a decision". */
export function AddMore({
  track,
  words,
  onPress,
}: {
  track: string;
  words: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      {...pressTag(track)}
      accessibilityRole="button"
      accessibilityLabel={words}
      onPress={onPress}
      style={({ pressed }) => [styles.line, pressed && styles.pressed]}
    >
      <Adding words={words} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: {
    alignSelf: "flex-start",
    minHeight: size.touch,
    justifyContent: "center",
    paddingRight: space[3],
  },
  pressed: { opacity: opacity.pressed },
});
