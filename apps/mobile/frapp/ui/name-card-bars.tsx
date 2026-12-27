import { StyleSheet, View } from "react-native";
import { color, radius, space } from "@repo/theme/phone";
import { SkeletonFace, SkeletonWords } from "@repo/ui/phone/skeleton";

/** A name card that is loading: its face, its name, its line and its status. */
export function NameCardBars() {
  return (
    <View style={styles.card}>
      <SkeletonFace size="card" />
      <View style={styles.words}>
        <SkeletonWords size="display" width="long" />
        <SkeletonWords size="body" width="medium" />
        <SkeletonWords size="body" width="short" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3.5],
    padding: space[4],
    borderRadius: radius.pane,
    backgroundColor: color.pane,
  },
  words: { flex: 1 },
});
