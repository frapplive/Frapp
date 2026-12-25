import { type ReactNode, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  CALENDAR_WORDS,
  calendarTaskMenuTarget,
  calendarTaskOpenId,
  eventTicket,
  eventTicketLabel,
  nothingOnSchedule,
  useDayTicks,
  useMemberDisplayNames,
  type CalendarSchedule,
  type EventRow,
  type ScheduleDay,
  type ScheduleOverdue,
  type ScheduleRow,
} from "@repo/hooks";
import {
  TASK_VIEW_WORDS,
  useWaitingOnYou,
} from "@repo/hooks/calendar-task-view";
import { useWarmRecord } from "@repo/hooks/place-reads";
import { asRoute } from "@/lib/href";
import { color, opacity, size, space, text } from "@repo/theme/phone";
import { Picture } from "@repo/ui/phone/drawing";
import { Ticket } from "@repo/ui/phone/ticket";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { useEventMenu } from "../events/event-menu";
import { councilVisitPath, eventPath, taskPath } from "../shell/places";
import { useTaskRowMenu } from "../tasks/task-menu";
import { DaySection } from "../ui/day-list";
import { useOwnInset } from "../ui/edge";
import { EmptyPlace, NothingFound } from "../ui/empty-place";
import { Face } from "../ui/face";
import { useThingMenu } from "../ui/menu";
import {
  layOf,
  NoteGrid,
  type NoteBox,
  type NoteLay,
  PressedNote,
} from "../ui/notes";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import { tellNoticeAs } from "../ui/toast";

const sayTicked = tellNoticeAs("calendar: ticked");

type TaskRow = Extract<ScheduleRow, { kind: "task" }>;

/** An event's ticket, the phone's half of web's `EventTicket`. */
function EventTicket({
  row,
  menu,
}: {
  row: EventRow;
  /** The event menu's rows (#7897): a long press opens them. */
  menu: ReturnType<typeof useEventMenu>;
}) {
  const warm = useWarmRecord();
  const router = useRouter();
  const { id, council } = row.event;
  const label = eventTicketLabel(row);
  const box = useRef<View>(null);
  // A council's event is the council's to change, so it has no menu.
  const thing = useThingMenu(council ? undefined : menu.entriesFor(row.event), {
    label,
    box,
  });
  return (
    <View
      ref={box}
      collapsable={false}
      style={{ marginHorizontal: useOwnInset(size.screenInset) }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        {...thing.actions}
        onPress={() =>
          router.push(asRoute(council ? councilVisitPath(id) : eventPath(id)))
        }
        onPressIn={council ? undefined : () => warm({ kind: "event", id })}
        onLongPress={thing.onLongPress}
        style={({ pressed }) =>
          (pressed || thing.isOpen) && { opacity: opacity.pressed }
        }
      >
        <Ticket {...eventTicket(row)} />
      </Pressable>
      {thing.node}
    </View>
  );
}

/** A task's note: opens its page, and a long press is its menu (#8003). */
function TaskNote({
  row,
  box,
  lay,
}: {
  row: TaskRow;
  box: NoteBox | null;
  lay: NoteLay;
}) {
  const router = useRouter();
  const warm = useWarmRecord();
  const id = calendarTaskOpenId(row.task);
  // A note of one group's copies acts on every copy; one that merged copies
  // of different tasks by title has no menu (`calendarTaskMenuTarget`).
  const target = calendarTaskMenuTarget(row.task);
  const menu = useTaskRowMenu(
    target?.taskId,
    target?.group ?? false,
    box && !box.done ? box.onPress : undefined,
  );
  return (
    <PressedNote
      track="Calendar task"
      title={row.task.title}
      line={row.meta}
      late={row.late && !box?.done}
      symbol="task"
      box={box}
      lay={lay}
      menu={menu}
      onPressIn={id ? () => warm({ kind: "task", id }) : undefined}
      onOpen={id ? () => router.push(asRoute(taskPath(id))) : undefined}
    />
  );
}

/** What waits on an officer, over the days: the first two, whose they are. */
function WaitingOnYou({
  taskRows,
  onTasks,
}: {
  taskRows: unknown;
  onTasks: () => void;
}) {
  const router = useRouter();
  const names = useMemberDisplayNames();
  const waiting = useWaitingOnYou(taskRows);
  if (waiting.length === 0) return null;
  const first = waiting.slice(0, 2);
  return (
    <View>
      <SectionHeader
        title={TASK_VIEW_WORDS.waitingOnYou}
        count={waiting.length}
        action={
          waiting.length > first.length ? (
            <LinkButton label={CALENDAR_WORDS.seeAll} onPress={onTasks} />
          ) : undefined
        }
      />
      <NoteGrid>
        {first.map((row, at) => (
          <PressedNote
            key={row.taskId}
            track="Calendar waiting on you"
            title={row.title}
            line={row.line}
            symbol="task"
            lead={
              row.from ? (
                <Face
                  name={names.nameFor(row.from) ?? null}
                  src={names.avatarFor(row.from)}
                  tint={names.avatarTintFor(row.from)}
                />
              ) : undefined
            }
            lay={layOf(at, first.length)}
            onOpen={() => router.push(asRoute(taskPath(row.taskId)))}
          />
        ))}
      </NoteGrid>
    </View>
  );
}

/** Its rows in the order the day gives them, with its tasks laid together. */
function dayRuns(rows: readonly ScheduleRow[]): ScheduleRow[][] {
  const runs: ScheduleRow[][] = [];
  for (const row of rows) {
    const last = runs.at(-1);
    if (last?.[0]!.kind === row.kind) last.push(row);
    else runs.push([row]);
  }
  return runs;
}

function Day({
  entry,
  overdue,
  boxOf,
  menu,
  onTasks,
  empty,
}: {
  entry: ScheduleDay;
  overdue?: ScheduleOverdue | null;
  boxOf: ReturnType<typeof useDayTicks>["boxOf"];
  menu: ReturnType<typeof useEventMenu>;
  onTasks: () => void;
  /** What a day with nothing on it shows. */
  empty?: ReactNode;
}) {
  // A plan's hold leaves nothing to tick, as on the Tasks page.
  const held = usePaidWriteHold().hold !== null;
  const box = (row: TaskRow): NoteBox | null => {
    const own = held ? null : boxOf(entry, row);
    return own;
  };
  return (
    <DaySection heading={entry.heading} date={entry.date}>
      {overdue ? (
        <NoteGrid>
          {[
            <PressedNote
              key="overdue"
              track="Calendar overdue tasks"
              title={CALENDAR_WORDS.overdue(overdue.count)}
              line={overdue.line}
              late
              symbol="task"
              lay={layOf(0, 1)}
              onOpen={onTasks}
            />,
          ]}
        </NoteGrid>
      ) : null}
      {dayRuns(entry.rows).map((run) => {
        const tasks = run.filter((row) => row.kind === "task");
        if (tasks.length > 0) {
          return (
            <NoteGrid key={tasks[0]!.key}>
              {tasks.map((row, at) => (
                <TaskNote
                  key={row.key}
                  row={row}
                  box={box(row)}
                  lay={layOf(at, tasks.length)}
                />
              ))}
            </NoteGrid>
          );
        }
        return run.map((row) =>
          row.kind === "event" ? (
            <EventTicket key={row.key} row={row} menu={menu} />
          ) : row.kind === "birthday" ? (
            <View key={row.key} style={styles.birthday}>
              <Picture name="cake" style={styles.cake} />
              <Text style={styles.birthdayWords}>
                {CALENDAR_WORDS.birthday(row.birthday)}
              </Text>
            </View>
          ) : null,
        );
      })}
      {entry.rows.length === 0 && !overdue ? empty : null}
    </DaySection>
  );
}

/**
 * What is on, day by day, from the one picked on the wall (#9143), web's
 * `calendar/calendar-days.tsx`: a birthday as a line, a task as a note with a
 * box to tick, an event as its ticket. From today, what waits on an officer is
 * over them.
 */
export function CalendarDays({
  schedule,
  taskRows,
  today,
  waiting,
  onTasks,
  onNew,
  unmet,
  onClearFilters,
}: {
  schedule: CalendarSchedule;
  /** The tasks' own read (`useCalendarData`'s `taskRows`). */
  taskRows: unknown;
  /** The list starts at today. */
  today: boolean;
  /** The tasks aren't read yet, so no day says it is empty (`tasksLoading`). */
  waiting: boolean;
  /** To the Tasks page. */
  onTasks: () => void;
  /** New event, for someone who may make one, and why it can't be pressed. */
  onNew?: () => void;
  unmet?: string | null;
  /** While filters are on (`clearCalendarFilters`). */
  onClearFilters?: () => void;
}) {
  const ticks = useDayTicks(schedule.days, taskRows, sayTicked);
  const menu = useEventMenu();
  const { earlier, overdue } = schedule;
  const days = { boxOf: ticks.boxOf, menu, onTasks };
  if (
    !waiting &&
    nothingOnSchedule({ ...schedule, days: ticks.days }) &&
    (today || onClearFilters)
  ) {
    return onClearFilters ? (
      <NothingFound
        query=""
        line={CALENDAR_WORDS.nothingFits}
        label={CALENDAR_WORDS.clearFilters}
        onClear={onClearFilters}
      />
    ) : (
      <EmptyPlace place="calendar" onAdd={onNew} unmet={unmet} />
    );
  }
  const quiet = (
    <EmptyLine line={CALENDAR_WORDS.nothingToday} waiting={waiting} />
  );
  return (
    <View style={styles.days}>
      {today ? <WaitingOnYou taskRows={taskRows} onTasks={onTasks} /> : null}
      {ticks.days.map((entry, index) => (
        <Day
          key={entry.day}
          {...days}
          entry={entry}
          overdue={index === 0 ? overdue : null}
          empty={
            today || waiting || index > 0 ? (
              quiet
            ) : (
              <EmptyPlace place="day" onAdd={onNew} unmet={unmet} />
            )
          }
        />
      ))}
      {earlier.length > 0 ? (
        <View style={styles.days}>
          <SectionHeader title={CALENDAR_WORDS.earlier} />
          {earlier.map((entry) => (
            <Day key={entry.day} {...days} entry={entry} />
          ))}
        </View>
      ) : null}
      {menu.dialogs}
    </View>
  );
}

const styles = StyleSheet.create({
  days: { gap: space[6] },
  birthday: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    paddingHorizontal: size.screenInset,
  },
  cake: { width: size.control, height: size.control },
  birthdayWords: { flex: 1, ...text("body", "medium"), color: color.text },
});
