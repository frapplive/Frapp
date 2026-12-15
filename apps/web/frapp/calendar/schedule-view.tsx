"use client";

import { useEffect } from "react";
import {
  CALENDAR_WORDS,
  useCalendarSchedule,
  useMemberDisplayNames,
  type CalendarData,
  type ScheduleDay,
  type ScheduleRow,
} from "@repo/hooks";
import { localIsoDate } from "@repo/formatting";
import { calendarTaskMenuTarget } from "@repo/hooks/calendar-tasks";
import { eventWebHref, moreLabel } from "@repo/validation";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import { useEventMenu } from "../events/event-menu";
import { TaskMenuHost, useTaskRowMenu } from "../tasks/task-menu";
import { useTaskPanel } from "../tasks/task-panel";
import { taskPagePath } from "../tasks/task-paths";
import { FactSymbol } from "../ui/fact-symbol";
import {
  DayGroup,
  DayList,
  DaySection,
  TaskCircle,
  TimeRow,
} from "../ui/day-list";
import { Face } from "../ui/face";
import { Group } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import { scrollWithin } from "../ui/scroll-within";
import { StatusSymbol } from "../ui/status-symbol";
import { S } from "../ui/symbol";

/** The id a day's section carries, so `?day=` can land on it. */
export function scheduleDayId(day: string): string {
  return `calendar-day-${day}`;
}

/**
 * Schedule (R2Schedule, R15Required): today first, then each day with
 * something on it, its tasks above its timed events. Tasks due before today
 * are one row under Today, which opens Tasks; today's own tasks are rows
 * under Today, their circles brighter until they turn late. With Required on: what is coming, then
 * "Earlier this semester" with how each went, and no count anywhere.
 */
export function ScheduleView({
  data,
  now,
  day,
  onOverdue,
}: {
  data: CalendarData;
  now: Date;
  /** A day the address names: listed, and scrolled to. */
  day?: string;
  onOverdue: () => void;
}) {
  const schedule = useCalendarSchedule(data, now, day);
  // Up and Down beside an open task step through its tasks as drawn (#8003).
  useTaskPanel(
    [...schedule.days, ...schedule.earlier].flatMap((entry) =>
      entry.rows.flatMap((row) => {
        if (row.kind !== "task") return [];
        const target = calendarTaskMenuTarget(row.task);
        const id =
          row.task.kind === "mine"
            ? row.task.taskId
            : (target?.taskId ?? row.task.assignees[0]?.taskId);
        return id ? [id] : [];
      }),
    ),
  );
  const names = useMemberDisplayNames();
  // An event row's right click is the event's own ⋯ (#7897).
  const menu = useEventMenu();

  useEffect(() => {
    if (!day) return;
    scrollWithin(document.getElementById(scheduleDayId(day)), {
      block: "start",
    });
  }, [day]);

  const rowOf = (row: ScheduleRow) => {
    if (row.kind === "event") {
      return (
        <TimeRow
          key={row.key}
          time={row.time}
          color={row.color}
          title={row.event.name}
          meta={row.meta}
          href={eventWebHref(row.event.id)}
          menu={() => menu.entriesFor(row.event)}
          menuLabel={moreLabel(row.event.name)}
          outline={row.now}
          outlineWord={row.now ? CALENDAR_WORDS.rowNow[row.now] : undefined}
          trailing={
            row.mark ? (
              <StatusSymbol status={row.mark.status} word={row.mark.word} />
            ) : row.required ? (
              // A fact, not a control (#7897): its word on hover.
              <FactSymbol
                icon={<S.attendance />}
                word={EVENT_PAGE_WORDS.facts.required}
              />
            ) : undefined
          }
        />
      );
    }
    if (row.kind === "task") return <ScheduleTaskRow key={row.key} row={row} />;
    return null;
  };

  const section = (entry: ScheduleDay, isToday: boolean) => {
    const birthdays = entry.rows.filter((row) => row.kind === "birthday");
    const rows = entry.rows.filter((row) => row.kind !== "birthday");
    const overdue = isToday ? schedule.overdue : null;
    return (
      <DaySection
        key={entry.day}
        id={scheduleDayId(entry.day)}
        heading={entry.heading}
        date={entry.date}
        current={isToday}
        above={
          birthdays.length > 0 ? (
            <div className="fr:flex fr:flex-col fr:gap-1 fr:px-control-inset">
              {birthdays.map((row) =>
                row.kind === "birthday" ? (
                  <p
                    key={row.key}
                    className="fr:m-0 fr:flex fr:items-center fr:gap-3 fr:text-label fr:text-text-muted"
                  >
                    <Face
                      name={row.birthday.title}
                      src={names.avatarFor(row.birthday.userId)}
                      tint={names.avatarTintFor(row.birthday.userId)}
                      size="small"
                    />
                    {CALENDAR_WORDS.birthday(row.birthday)}
                  </p>
                ) : null,
              )}
            </div>
          ) : undefined
        }
      >
        {rows.length > 0 || overdue ? (
          <DayGroup>
            {overdue ? (
              <TimeRow
                title={CALENDAR_WORDS.overdue(overdue.count)}
                meta={overdue.line}
                onOpen={onOverdue}
                trailing={
                  <S.open
                    aria-hidden="true"
                    className="fr:size-icon fr:text-text-muted"
                  />
                }
              />
            ) : null}
            {rows.map(rowOf)}
          </DayGroup>
        ) : birthdays.length === 0 ? (
          <Group>
            <EmptyLine>
              {isToday
                ? CALENDAR_WORDS.nothingToday
                : CALENDAR_WORDS.nothingThisDay}
            </EmptyLine>
          </Group>
        ) : null}
      </DaySection>
    );
  };

  const today = localIsoDate(now);
  return (
    <TaskMenuHost>
      <DayList label={CALENDAR_WORDS.schedule}>
        {menu.dialogs}
        {data.picks.required &&
        schedule.days.length === 0 &&
        schedule.earlier.length === 0 ? (
          <EmptyLine>{CALENDAR_WORDS.nothingRequired}</EmptyLine>
        ) : null}
        {schedule.days.map((entry) => section(entry, entry.day === today))}
        {schedule.earlier.length > 0 ? (
          <>
            <SectionHeader title={CALENDAR_WORDS.earlier} />
            {schedule.earlier.map((entry) => section(entry, false))}
          </>
        ) : null}
      </DayList>
    </TaskMenuHost>
  );
}

/**
 * A Schedule task row. Its right click is the task's menu (#8003), as on
 * Calendar's Tasks; a row of one group's copies acts on every copy, and a
 * row that merged copies of different tasks has none
 * (`calendarTaskMenuTarget`).
 */
function ScheduleTaskRow({
  row,
}: {
  row: Extract<ScheduleRow, { kind: "task" }>;
}) {
  const target = calendarTaskMenuTarget(row.task);
  const openTaskId = useTaskPanel();
  const taskId =
    row.task.kind === "mine" ? row.task.taskId : row.task.assignees[0]?.taskId;
  const menu = useTaskRowMenu({
    taskId: target?.taskId,
    title: row.task.title,
    group: target?.group ?? false,
  });
  return (
    <TimeRow
      lead={
        <TaskCircle overdue={row.due === "late"} today={row.due === "today"} />
      }
      title={row.task.title}
      meta={row.meta}
      href={taskId ? taskPagePath(taskId) : undefined}
      current={taskId !== undefined && taskId === openTaskId}
      {...menu}
    />
  );
}
