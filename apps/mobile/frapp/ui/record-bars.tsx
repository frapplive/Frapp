import { StyleSheet, View } from "react-native";
import { size, space } from "@repo/theme/phone";
import { Group } from "@repo/ui/phone/group";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
  SkeletonWords,
} from "@repo/ui/phone/skeleton";

/** One record while it loads (an event, a task): its head over its first section. */
export function RecordBars({ label }: { label: string }) {
  return (
    <Skeleton label={label}>
      <View style={styles.body}>
        <View style={styles.head}>
          <SkeletonWords size="pageName" width="long" />
          <SkeletonWords size="label" width="short" />
          <SkeletonWords />
          <SkeletonWords size="meta" width="short" />
        </View>
        <View style={styles.section}>
          <SkeletonHeading />
          <Group>
            <SkeletonRow />
            <SkeletonRow width="short" />
          </Group>
        </View>
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  head: { gap: space[1], paddingHorizontal: size.screenInset },
  section: { gap: space[1] },
});
