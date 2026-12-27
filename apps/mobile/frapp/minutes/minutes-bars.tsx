import { StyleSheet, View } from "react-native";
import { MINUTES_PAGE_COPY } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { AtInset } from "@repo/ui/phone/edge";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonTasks,
  SkeletonTicket,
  SkeletonWords,
} from "../ui/states";

/**
 * Minutes while they are read: In short, then a card. With their ticket over
 * them on a page of their own, and under the event's own on its page.
 */
export function MinutesBars({ ticket = false }: { ticket?: boolean }) {
  return (
    <Skeleton label={MINUTES_PAGE_COPY.loading}>
      <View style={styles.body}>
        {ticket ? <SkeletonTicket next /> : null}
        <View style={styles.part}>
          <SkeletonHeading over="section" />
          <AtInset>
            <SkeletonWords size="body" width="long" />
            <SkeletonWords size="body" />
          </AtInset>
        </View>
        <View style={styles.part}>
          <SkeletonHeading over="section" />
          <SkeletonTasks count={1} />
        </View>
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  part: { gap: space[2] },
});
