import { StyleSheet, View } from "react-native";
import { CALENDAR_WORDS } from "@repo/hooks";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import { space } from "@repo/theme/phone";
import { Group } from "../ui/row";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
  SkeletonTicket,
} from "../ui/states";

/** Tickets on each day, today first. */
const DAYS = [2, 1, 2] as const;

/** Calendar's days while they load: each one's name over its tickets. */
export function DayBars() {
  return (
    <Skeleton label={CALENDAR_WORDS.loading}>
      <View style={styles.days}>
        {DAYS.map((tickets, day) => (
          <View key={day} style={styles.day}>
            <SkeletonHeading />
            {Array.from({ length: tickets }, (_, ticket) => (
              <SkeletonTicket key={ticket} next={day + ticket === 0} />
            ))}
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
  days: { gap: space[6] },
  day: { gap: space[2.5] },
});
