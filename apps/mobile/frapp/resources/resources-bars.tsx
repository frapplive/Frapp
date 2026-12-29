import { StyleSheet, View } from "react-native";
import { RESOURCES_WORDS } from "@repo/hooks";
import { space } from "@repo/theme/phone";
import { Group } from "@repo/ui/phone/group";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
  SkeletonTicket,
} from "@repo/ui/phone/skeleton";

/** How many rows stand in for a long list of files. */
const FILE_BARS_MOST = 12;

/** Resources while it loads: the last meeting, then files; a folder is files. */
export function ResourcesBars({ folder = false }: { folder?: boolean }) {
  return (
    <Skeleton label={RESOURCES_WORDS.loading}>
      <View style={styles.page}>
        {folder ? null : (
          <View style={styles.section}>
            <SkeletonHeading />
            <SkeletonTicket next />
          </View>
        )}
        <View style={styles.section}>
          {folder ? null : <SkeletonHeading />}
          <Group>{fileBars(5)}</Group>
        </View>
      </View>
    </Skeleton>
  );
}

/** A list of files that is loading: `count` of them, up to a screenful. */
export function ResourcesFileBars({ count }: { count: number }) {
  return (
    <Skeleton label={RESOURCES_WORDS.loading}>
      <Group>{fileBars(count)}</Group>
    </Skeleton>
  );
}

/** What a search finds while it loads: files, under their word. */
export function ResourcesFoundBars() {
  return (
    <Skeleton label={RESOURCES_WORDS.loading}>
      <View style={styles.section}>
        <SkeletonHeading />
        <Group>{fileBars(5)}</Group>
      </View>
    </Skeleton>
  );
}

/** `count` files that are loading, as rows of a group others stand in. */
export function fileBars(count: number) {
  return Array.from({ length: Math.min(count, FILE_BARS_MOST) }, (_, row) => (
    <SkeletonRow
      key={`bar-${row}`}
      lead="file"
      width={row % 2 ? "medium" : "long"}
    />
  ));
}

const styles = StyleSheet.create({
  page: { gap: space[6] },
  section: { gap: space[1.5] },
});
