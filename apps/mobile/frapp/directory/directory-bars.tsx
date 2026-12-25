import { StyleSheet, View } from "react-native";
import { DIRECTORY_WORDS as WORDS } from "@repo/hooks";
import { Group } from "../ui/row";
import { size, space } from "@repo/theme/phone";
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

/** The Directory's screen before its reads can start: its search, then its lists and Filter, over its list. */
export function DirectoryPageBars() {
  return (
    <View style={styles.body}>
      <View style={styles.tools}>
        <SkeletonControl />
        <View style={styles.pills}>
          <SkeletonControl size="button" />
          <SkeletonControl size="button" />
        </View>
      </View>
      <DirectoryBars />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  tools: { gap: space[2.5], paddingHorizontal: size.screenInset },
  // The lists' picker and Filter, one large control each (#8315).
  pills: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    height: size.controlLarge,
  },
});
