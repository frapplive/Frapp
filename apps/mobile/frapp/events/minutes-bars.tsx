import { StyleSheet, View } from "react-native";
import { MINUTES_PAGE_COPY } from "@repo/validation";
import { size, space } from "@repo/theme/phone";
import { Group } from "../ui/row";
import {
  Skeleton,
  SkeletonControl,
  SkeletonHeading,
  SkeletonRow,
} from "../ui/states";

/**
 * An event's tabs while its minutes are read, once it is over: posted
 * minutes change which tabs there are and which one opens, so they land with
 * the tabs instead of moving them.
 */
export function MinutesBars() {
  return (
    <Skeleton label={MINUTES_PAGE_COPY.loading}>
      <View style={styles.body}>
        <View style={styles.inset}>
          <SkeletonControl />
        </View>
        <View>
          <SkeletonHeading over="section" />
          <Group>
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" width="short" />
          </Group>
        </View>
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  inset: { paddingHorizontal: size.screenInset },
});
