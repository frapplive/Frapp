import { type ReactNode, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  CALENDAR_WORDS,
  type CalendarSchedule,
  type EventRow,
  type ScheduleDay,
  type ScheduleOverdue,
  type ScheduleRow,
  calendarTaskMenuTarget,
  calendarTaskOpenId,
  calendarTaskStub,
  eventTicket,
  eventTicketLabel,
  nothingOnSchedule,
  useDayTicks,
  useMemberDisplayNames,
} from "@repo/hooks";
import {
  TASK_VIEW_WORDS,
  type WaitingOnYou as WaitingTask,
} from "@repo/hooks/calendar-task-view";
import { useWarmRecord } from "@repo/hooks/place-reads";
import type { PaperBox } from "@repo/hooks/paper-box";
import { asRoute } from "@/lib/href";
import { color, size, space, text } from "@repo/theme/phone";
import { Picture } from "@repo/ui/phone/drawing";
import { Ticket } from "@repo/ui/phone/ticket";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { useEventMenu } from "../events/event-menu";
import {
  councilEventPath,
  councilVisitPath,
  eventPath,
  taskPath,
} from "../shell/places";
import { useTaskRowMenu } from "../tasks/task-menu";
import { useOwnInset } from "@repo/ui/phone/edge";
import { EmptyPlace, NothingFound } from "@repo/ui/phone/empty-place";
import { useThingMenu } from "@repo/ui/phone/menu";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { tellNoticeAs } from "@repo/ui/phone/toast";
import { WaitingCard } from "./waiting-card";
import { PressedTask, TaskStack } from "@repo/ui/phone/task-card";
import { memberFace } from "@repo/hooks/member-face";
import { Face } from "@repo/ui/phone/face";
import { CardPress } from "@repo/ui/phone/card-press";
import { DaySection } from "@repo/ui/phone/day-section";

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
  const { id, council, own } = row.event;
  const path = own
    ? councilEventPath(id)
    : council
      ? councilVisitPath(id)
      : eventPath(id);
  const changes = !council && !own;
  const label = eventTicketLabel(row);
  const box = useRef<View>(null);
  // A council's event is the council's to change, so it has no menu.
  const thing = useThingMenu(changes ? menu.entriesFor(row.event) : undefined, {
    label,
    box,
  });
  return (
    <View
      ref={box}
      collapsable={false}
      style={{ marginHorizontal: useOwnInset(size.screenInset) }}
    >
      <CardPress
        label={label}
        corners="control"
        held={thing.isOpen}
        {...thing.actions}
        onPress={() => router.push(asRoute(path))}
        onPressIn={changes ? () => warm({ kind: "event", id }) : undefined}
        onLongPress={thing.onLongPress}
      >
        <Ticket {...eventTicket(row)} />
      </CardPress>
      {thing.node}
    </View>
  );
}

/** A task's card: opens its page, and a long press is its menu (#8003). */
function DayTask({ row, box }: { row: TaskRow; box: PaperBox | null }) {
  const names = useMemberDisplayNames();
  const router = useRouter();
  const warm = useWarmRecord();
  const id = calendarTaskOpenId(row.task);
  // A card of one group's copies acts on every copy; one that merged copies
  // of different tasks by title has no menu (`calendarTaskMenuTarget`).
  const target = calendarTaskMenuTarget(row.task);
  const menu = useTaskRowMenu(
    target?.taskId,
    target?.group ?? false,
    box && !box.done ? box.onPress : undefined,
  );
  const stub = calendarTaskStub(row.task);
  const [person, ...others] = "people" in stub ? stub.people : [];
  return (
    <PressedTask
      track="Calendar task"
      title={row.task.title}
      line={row.meta}
      late={row.late && !box?.done}
      box={box ?? ("box" in stub ? stub.box : null)}
      symbol="people"
      lead={
        person && others.length === 0 ? (
          <Face size="medium" {...memberFace(names, person)} />
        ) : undefined
      }
      menu={menu}
      onPressIn={id ? () => warm({ kind: "task", id }) : undefined}
      onOpen={id ? () => router.push(asRoute(taskPath(id))) : undefined}
    />
  );
}

/** What waits on an officer: the first two, whose they are. */
export function WaitingOnYou({
  waiting,
  onTasks,
}: {
  /** `useWaitingOnYou`. */
  waiting: readonly WaitingTask[];
  onTasks: () => void;
}) {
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
      <TaskStack>
        {first.map((row) => (
          <WaitingCard key={row.taskId} waiting={row} />
        ))}
      </TaskStack>
    </View>
  );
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
  onTasks?: (whose: ScheduleOverdue["whose"]) => void;
  /** What a day with nothing on it shows. */
  empty?: ReactNode;
}) {
  // A plan's hold leaves nothing to tick, as on the Tasks page.
  const held = usePaidWriteHold().hold !== null;
  return (
    <DaySection heading={entry.heading} date={entry.date}>
      {overdue ? (
        <TaskStack>
          <PressedTask
            track="Calendar overdue tasks"
            title={CALENDAR_WORDS.overdue(overdue.count)}
            line={overdue.line}
            late
            symbol="task"
            onOpen={onTasks && (() => onTasks(overdue.whose))}
          />
        </TaskStack>
      ) : null}
      {entry.rows.map((row) =>
        row.kind === "task" ? (
          <TaskStack key={row.key}>
            <DayTask row={row} box={held ? null : boxOf(entry, row)} />
          </TaskStack>
        ) : row.kind === "event" ? (
          <EventTicket key={row.key} row={row} menu={menu} />
        ) : row.kind === "birthday" ? (
          <View key={row.key} style={styles.birthday}>
            <Picture name="cake" style={styles.cake} />
            <Text style={styles.birthdayWords}>
              {CALENDAR_WORDS.birthday(row.birthday)}
            </Text>
          </View>
        ) : null,
      )}
      {entry.rows.length === 0 && !overdue ? empty : null}
    </DaySection>
  );
}

/**
 * What is on, day by day, from the one picked on the wall (#9143), web's
 * `calendar/calendar-days.tsx`: a birthday as a line, a task as its card with
 * a box to tick, an event as its ticket.
 */
export function CalendarDays({
  schedule,
  taskRows,
  today,
  waiting = false,
  onTasks,
  onNew,
  unmet,
  onClearFilters,
}: {
  schedule: CalendarSchedule;
  /** The tasks' own read (`useCalendarData`'s `taskRows`). */
  taskRows?: unknown;
  /** The list starts at today. */
  today: boolean;
  /** The tasks aren't read yet, so no day says it is empty (`tasksLoading`). */
  waiting?: boolean;
  /** To the Tasks page, on whose the late ones are; a council has none. */
  onTasks?: (whose: ScheduleOverdue["whose"]) => void;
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
    <EmptyLine line={waiting ? null : CALENDAR_WORDS.nothingToday} />
  );
  return (
    <View style={styles.days}>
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
