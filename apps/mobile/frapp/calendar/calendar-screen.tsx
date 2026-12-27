import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { localIsoDate } from "@repo/formatting";
import {
  CALENDAR_WORDS,
  clearCalendarFilters,
  useCalendarData,
  useCalendarSchedule,
  useNow,
  useWallPage,
} from "@repo/hooks";
import { useWaitingOnYou } from "@repo/hooks/calendar-task-view";
import { useKeptView } from "@repo/hooks/kept-view";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  EVENT_CREATE_PERMISSIONS,
  canAll,
  newThingLabel,
} from "@repo/validation";
import { paper } from "@repo/theme/paper";
import { opacity, size, space, text } from "@repo/theme/phone";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { newEventPath, SHELL_PATHS, tasksPath } from "../shell/places";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellNav } from "../shell/use-shell-nav";
import { TaskMenuHost } from "../tasks/task-menu";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { DayBars } from "./calendar-bars";
import { CalendarDays, WaitingOnYou } from "./calendar-days";
import { ShownMenu } from "./shown-menu";
import { WallCalendar } from "./wall-calendar";

/**
 * Calendar on the phone (#9143), web's `calendar/calendar-page.tsx`: the
 * calendar on the wall with its month for the page's name, and under it what
 * is on from the day picked. Whose it shows and what is on it are the word on
 * its band. Tasks have a page of their own (`TasksScreen`), which that word's
 * list and the notes here open.
 *
 * New event pushes its form (#7008), only for who may make one
 * (`EVENT_CREATE_PERMISSIONS`) and greyed while the chapter's plan holds
 * writes. It starts on the day picked.
 */
export function CalendarScreen({
  initialDay,
}: {
  /** The day the list starts at, `YYYY-MM-DD`: an address's. */
  initialDay?: string;
} = {}) {
  const router = useRouter();
  const open = useShellNav();
  const now = new Date(useNow());
  // As this phone last saw them until the live ones land (#8691), so the
  // button doesn't arrive late. The form it opens checks the live ones.
  const { permissions } = useShellLook().access;
  const hold = usePaidWriteHold();
  const today = localIsoDate(now);
  const [picked, setPicked] = useKeptView<string | null>(
    "calendar:day",
    null,
    initialDay,
  );
  const day = picked ?? today;
  const wall = useWallPage(day, setPicked, now, {
    asked: initialDay !== undefined,
  });
  const data = useCalendarData(now, [wall.page, day]);
  const schedule = useCalendarSchedule(data, now, day);
  const waiting = useWaitingOnYou(data.taskRows);
  const onTasks = () => open(SHELL_PATHS.tasks);
  const newEvent =
    canAll(EVENT_CREATE_PERMISSIONS, permissions) && !hold.chatOnly
      ? () => router.push(newEventPath(picked ?? undefined))
      : undefined;

  return (
    <Screen
      bar={{
        main: newEvent
          ? {
              label: newThingLabel(CALENDAR_WORDS.event),
              track: "New event",
              symbol: "addToCalendar",
              unmet: hold.hold,
              onPress: newEvent,
            }
          : null,
      }}
      refreshable
      header={<Header />}
    >
      <View style={styles.page}>
        <WallCalendar
          data={data}
          now={now}
          wall={wall}
          day={day}
          aside={
            <>
              {wall.toToday ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={wall.toToday}
                  style={({ pressed }) => [
                    styles.today,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.todayWords}>{CALENDAR_WORDS.today}</Text>
                </Pressable>
              ) : null}
              <ShownMenu data={data} onTasks={onTasks} />
            </>
          }
        />
        <ReadOnlyRow />
        {data.failed ? (
          <ErrorCard
            title={CALENDAR_WORDS.cantLoad}
            retrying={data.retrying}
            onRetry={data.retry}
          />
        ) : data.loading || (day === today && waiting === null) ? (
          // The days come with what waits on you, which is over them.
          <DayBars />
        ) : (
          // A task's long press is its menu (#8003).
          <TaskMenuHost>
            {day === today && waiting ? (
              <WaitingOnYou waiting={waiting} onTasks={onTasks} />
            ) : null}
            <CalendarDays
              schedule={schedule}
              taskRows={data.taskRows}
              today={day === today}
              waiting={data.tasksLoading}
              onTasks={(whose) => open(tasksPath(whose))}
              onNew={newEvent}
              unmet={hold.hold}
              onClearFilters={clearCalendarFilters(data)}
            />
          </TaskMenuHost>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[5] },
  today: {
    minHeight: size.touch,
    justifyContent: "center",
    paddingHorizontal: space[2],
  },
  pressed: { opacity: opacity.pressed },
  todayWords: { ...text("body", "semibold"), color: paper.inkLight },
});
