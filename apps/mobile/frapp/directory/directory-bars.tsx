import { StyleSheet, View } from "react-native";
import { DIRECTORY_WORDS as WORDS } from "@repo/hooks";
import { Group } from "../ui/row";
import { size, space } from "../theme";
import { Skeleton, SkeletonControl, SkeletonRow } from "../ui/states";

const NAMES = ["medium", "short", "medium", "long", "short", "medium"] as const;

/** The Directory's list while it loads. */
export function DirectoryBars() {
  return (
    <Skeleton label={WORDS.loading}>
      <Group>
        {NAMES.map((width, row) => (
          <SkeletonRow key={row} width={width} />
        ))}
      </Group>
    </Skeleton>
  );
}

/** The Directory's screen before its reads can start: its search and its sort over its list. */
export function DirectoryPageBars() {
  return (
    <View style={styles.body}>
      <View style={styles.tools}>
        <SkeletonControl />
        <View style={styles.pills}>
          <SkeletonControl size="chip" />
          <SkeletonControl size="chip" />
        </View>
      </View>
      <DirectoryBars />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  tools: { gap: space[2.5], paddingHorizontal: size.screenInset },
  // The filter button's height, as its row will be.
  pills: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    height: size.control,
  },
});
