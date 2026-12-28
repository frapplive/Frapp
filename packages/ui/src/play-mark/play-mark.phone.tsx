import { color } from "@repo/theme/phone";
import { StyleSheet, View } from "react-native";
import { phoneLook } from "../look/phone";
import { Symbol } from "../symbol/symbol.phone";
import { playMarkLook } from "./play-mark.look";
import type { PlayMarkProps } from "./play-mark.model";

const ui = phoneLook(playMarkLook);

/**
 * The round play mark over a video's first frame. It stands in the middle of
 * the picture that holds it and takes no presses.
 */
export function PlayMark({ size = "large" }: PlayMarkProps) {
  return (
    <View pointerEvents="none" style={styles.middle}>
      <View {...ui("frame", { size })}>
        <Symbol name="play" size={size} tint={color.text} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  middle: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
});
