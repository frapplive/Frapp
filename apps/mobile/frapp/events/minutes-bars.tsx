import { StyleSheet, View } from "react-native";
import { MINUTES_PAGE_COPY } from "@repo/validation";
import { size, space } from "@repo/theme/phone";
import { Group } from "../ui/row";
import { Skeleton, SkeletonHeading, SkeletonRow } from "../ui/states";
import { ViewWordComing } from "../ui/view-word";

/**
 * An event's sections while its minutes are read, once it is over: posted
 * minutes change which there are and which one opens, so they land together
 * instead of moving.
 */
export function MinutesBars() {
  return (
    <Skeleton label={MINUTES_PAGE_COPY.loading}>
      <View style={styles.body}>
        <View style={styles.inset}>
          <ViewWordComing />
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
