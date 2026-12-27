import { StyleSheet, View } from "react-native";
import { CALENDAR_WORDS } from "@repo/hooks";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import { space } from "@repo/theme/phone";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonTasks,
  SkeletonTicket,
} from "@repo/ui/phone/skeleton";

/** Tickets on each day, today first. */
const DAYS = [2, 1, 2] as const;

/** Calendar's days while they load: each one's name over its tickets. */
export function DayBars() {
  return (
    <Skeleton label={CALENDAR_WORDS.loading}>
      <View style={styles.days}>
        {DAYS.map((tickets, day) => (
          <View key={day} style={styles.day}>
            <SkeletonHeading over="day" />
            {Array.from({ length: tickets }, (_, ticket) => (
              <SkeletonTicket key={ticket} next={day + ticket === 0} />
            ))}
          </View>
        ))}
      </View>
    </Skeleton>
  );
}

/** Tasks while they load: a section's name over its cards. */
export function TasksBars() {
  return (
    <Skeleton label={TASK_VIEW_WORDS.loading}>
      <View style={styles.day}>
        <SkeletonHeading />
        <SkeletonTasks count={3} />
      </View>
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  days: { gap: space[6] },
  day: { gap: space[2.5] },
});
