import { StyleSheet, View } from "react-native";
import { CALENDAR_WORDS } from "@repo/hooks";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import { space } from "@repo/theme/phone";
import { Group } from "../ui/row";
import { Skeleton, SkeletonHeading, SkeletonRow } from "../ui/states";

/** Rows on each day, today first. */
const DAYS = [2, 1, 2] as const;

/** Schedule while it loads: each day's name over its rows. */
export function ScheduleBars() {
  return (
    <Skeleton label={CALENDAR_WORDS.loading}>
      <View style={styles.days}>
        {DAYS.map((rows, day) => (
          <View key={day} style={styles.day}>
            <SkeletonHeading />
            <Group>
              {Array.from({ length: rows }, (_, row) => (
                <SkeletonRow
                  key={row}
                  lead="time"
                  width={row === 0 ? "long" : "medium"}
                />
              ))}
            </Group>
          </View>
        ))}
      </View>
    </Skeleton>
  );
}

/** Tasks while they load: a section's name over its rows. */
export function TasksBars() {
  return (
    <Skeleton label={TASK_VIEW_WORDS.loading}>
      <View style={styles.day}>
        <SkeletonHeading over="section" />
        <Group>
          <SkeletonRow lead="circle" width="long" />
          <SkeletonRow lead="circle" />
          <SkeletonRow lead="circle" width="long" />
        </Group>
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  days: { gap: space[4] },
  day: { gap: space[2] },
});
