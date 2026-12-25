import { useRef, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  CALENDAR_WORDS,
  calendarTaskAccessibleLabel,
  calendarTaskMenuTarget,
  dayRuns,
  eventTicket,
  eventTicketLabel,
  nothingOnSchedule,
  useMemberDisplayNames,
  type CalendarSchedule,
  type EventRow,
  type ScheduleDay,
  type ScheduleRow,
} from "@repo/hooks";
import { recordMentionToken } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { openBodyLink } from "../chat/open-link";
import { councilVisitPath } from "../shell/places";
import { color, opacity, size, space, text } from "@repo/theme/phone";
import { Ticket } from "@repo/ui/phone/ticket";
import { useWarmRecord } from "@repo/hooks/place-reads";
import { useEventMenu } from "../events/event-menu";
import { useOwnInset } from "../ui/edge";
import { EmptyPlace, NothingFound } from "../ui/empty-place";
import { DaySection, TaskCircle } from "../ui/day-list";
import { Face } from "../ui/face";
import { useThingMenu } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import { useTaskRowMenu } from "../tasks/task-menu";
import { Symbol } from "../ui/symbol";

/**
 * An event or a task opens its page as the chat cards open them
 * (`event-card.tsx`, `task-card.tsx`): an event its new screen (3A6, #7005,
 * `open-link.ts`), a task its new screen (3A8, #7007).
 */
function openEvent(id: string) {
  openBodyLink(recordMentionToken("event", id));
}

function openTask(id: string) {
  openBodyLink(recordMentionToken("task", id));
}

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
          council ? router.push(asRoute(councilVisitPath(id))) : openEvent(id)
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

/** A task's row: opens its screen; a long press is its menu (#8003). */
function ScheduleTaskRow({
  row,
}: {
  row: Extract<ScheduleRow, { kind: "task" }>;
}) {
  const taskId =
    row.task.kind === "mine" ? row.task.taskId : row.task.assignees[0]?.taskId;
  // A row of one group's copies acts on every copy; one that merged copies
  // of different tasks by title has no menu (`calendarTaskMenuTarget`).
  const target = calendarTaskMenuTarget(row.task);
  const warm = useWarmRecord();
  const menu = useTaskRowMenu(target?.taskId, target?.group ?? false);
  return (
    <Row
      menu={menu}
      lead={
        <TaskCircle overdue={row.due === "late"} today={row.due === "today"} />
      }
      title={row.task.title}
      meta={row.meta}
      label={calendarTaskAccessibleLabel(row.task)}
      onOpen={taskId ? () => openTask(taskId) : undefined}
      onPressIn={taskId ? () => warm({ kind: "task", id: taskId }) : undefined}
    />
  );
}

/**
 * One day: its birthdays as quiet lines, then its rows in one group, or a
 * line saying there is nothing. Today carries the overdue row first.
 */
export function ScheduleDayView({
  entry,
  overdue,
  onOverdue,
  empty,
  waiting = false,
}: {
  entry: ScheduleDay;
  overdue?: { count: number; line: string } | null;
  onOverdue?: () => void;
  /** What an empty day shows, or nothing to leave it out. */
  empty?: ReactNode;
  /** The day isn't read yet, so it doesn't say it is empty. */
  waiting?: boolean;
}) {
  const names = useMemberDisplayNames();
  // An event row's long press is the event's own ⋯ (#7897), as web's right
  // click is.
  const menu = useEventMenu();
  const birthdays = entry.rows.filter((row) => row.kind === "birthday");
  const rows = entry.rows.filter((row) => row.kind !== "birthday");
  return (
    <DaySection
      heading={entry.heading}
      date={entry.date}
      above={birthdays.map((row) =>
        row.kind === "birthday" ? (
          <View key={row.key} style={styles.birthday}>
            <Face
              name={row.birthday.title}
              src={names.avatarFor(row.birthday.userId)}
              tint={names.avatarTintFor(row.birthday.userId)}
              size="small"
            />
            <Text style={styles.birthdayWords}>
              {CALENDAR_WORDS.birthday(row.birthday)}
            </Text>
          </View>
        ) : null,
      )}
    >
      {rows.length > 0 || overdue ? (
        <View style={styles.rows}>
          {overdue ? (
            <Group>
              <Row
                title={CALENDAR_WORDS.overdue(overdue.count)}
                meta={overdue.line}
                onOpen={onOverdue}
                trailing={<Symbol name="open" tint={color.textMuted} />}
              />
            </Group>
          ) : null}
          {dayRuns(rows).map((run) =>
            run.tickets ? (
              run.rows.map((row) => (
                <EventTicket key={row.key} row={row} menu={menu} />
              ))
            ) : (
              <Group key={run.rows[0]!.key}>
                {run.rows.map((row) => (
                  <ScheduleTaskRow key={row.key} row={row} />
                ))}
              </Group>
            ),
          )}
          {menu.dialogs}
        </View>
      ) : birthdays.length === 0 && empty ? (
        <Group>
          {waiting ? (
            <EmptyLine line={CALENDAR_WORDS.nothingToday} waiting />
          ) : (
            empty
          )}
        </Group>
      ) : null}
    </DaySection>
  );
}

/**
 * Schedule on the phone (R2Phones, R15Required), web's
 * `calendar/schedule-view.tsx`: the same days and rows from
 * `useCalendarSchedule`, each day's name over its group.
 */
export function ScheduleView({
  schedule,
  waiting,
  onOverdue,
  onNew,
  unmet,
  onClearFilters,
}: {
  schedule: CalendarSchedule;
  /** The tasks aren't read yet (`tasksLoading`). */
  waiting: boolean;
  onOverdue: () => void;
  /** New event, for someone who may make one, and why it can't be pressed. */
  onNew?: () => void;
  unmet?: string | null;
  /** While filters are on (`clearCalendarFilters`). */
  onClearFilters?: () => void;
}) {
  const { days, earlier, overdue } = schedule;
  if (!waiting && nothingOnSchedule(schedule)) {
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
  return (
    <View style={styles.days}>
      {days.map((entry, index) => (
        <ScheduleDayView
          key={entry.day}
          entry={entry}
          overdue={index === 0 ? overdue : null}
          onOverdue={onOverdue}
          empty={
            index === 0 ? (
              <EmptyLine line={CALENDAR_WORDS.nothingToday} />
            ) : undefined
          }
          waiting={waiting}
        />
      ))}
      {earlier.length > 0 ? (
        <View style={styles.days}>
          <SectionHeader title={CALENDAR_WORDS.earlier} />
          {earlier.map((entry) => (
            <ScheduleDayView key={entry.day} entry={entry} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  days: { gap: space[4] },
  rows: { gap: space[2.5] },
  birthday: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    paddingHorizontal: size.screenInset,
  },
  birthdayWords: { ...text("label"), color: color.textMuted },
});
