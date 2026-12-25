import { StyleSheet, View } from "react-native";
import { space } from "@repo/theme/phone";
import { Group } from "./row";
import { Skeleton, SkeletonHead, SkeletonHeading, SkeletonRow } from "./states";

/** One record while it loads (an event, a task): its head over its first section. */
export function RecordBars({ label }: { label: string }) {
  return (
    <Skeleton label={label}>
      <View style={styles.body}>
        <SkeletonHead />
        <View style={styles.section}>
          <SkeletonHeading over="section" />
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
  section: { gap: space[1] },
});
