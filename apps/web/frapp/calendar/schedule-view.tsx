"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import {
  CALENDAR_WORDS,
  calendarTaskOpenId,
  dayRuns,
  eventTicket,
  eventTicketLabel,
  nothingOnSchedule,
  useCalendarSchedule,
  useMemberDisplayNames,
  type CalendarData,
  type EventRow,
  type ScheduleDay,
  type ScheduleOverdue,
  type ScheduleRow,
  clearCalendarFilters,
} from "@repo/hooks";
import { localIsoDate } from "@repo/formatting";
import { calendarTaskMenuTarget } from "@repo/hooks/calendar-tasks";
import { moreLabel } from "@repo/validation";
import { Ticket } from "@repo/ui/web/ticket";
import { useEventMenu } from "../events/event-menu";
import { TaskMenuHost, useTaskRowMenu } from "../tasks/task-menu";
import {
  useEventPanel,
  useEventPanelHref,
  useTaskPanel,
  useTaskPanelHref,
} from "./calendar-panel";
import { cn } from "../ui/cn";
import { EmptyPlace, NothingFound } from "../ui/empty-place";
import { DayList, DaySection, TaskCircle } from "../ui/day-list";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { ContextMenu } from "../ui/menu";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import { S } from "../ui/symbol";

/**
 * One day's rows: its birthdays as quiet lines, then its tasks and events in
 * one group, or its empty state. Shared by Schedule (with the day's name
 * column) and Month's day pane (without it, since the pane header names the
 * day).
 */
export function ScheduleDayView({
  entry,
  isToday = false,
  overdue = null,
  onOverdue,
  showHeading = true,
  empty,
  waiting = false,
  menu,
}: {
  entry: ScheduleDay;
  isToday?: boolean;
  overdue?: ScheduleOverdue | null;
  onOverdue?: () => void;
  /** Leave out the day's name column when a header already names the day. */
  showHeading?: boolean;
  /** Drawn when the day has no rows, birthdays or overdue row. */
  empty?: ReactNode;
  /** The day's tasks aren't read yet, so an empty day doesn't say it is. */
  waiting?: boolean;
  /** Shared event menu host when rendering many days in Schedule. */
  menu: ReturnType<typeof useEventMenu>;
}) {
  const names = useMemberDisplayNames();
  const birthdays = entry.rows.filter((row) => row.kind === "birthday");
  const rows = entry.rows.filter((row) => row.kind !== "birthday");

  const above =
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
    ) : undefined;

  const content =
    rows.length > 0 || overdue ? (
      <div className="fr:flex fr:flex-col fr:gap-2.5">
        {overdue ? (
          <Group>
            <Row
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
          </Group>
        ) : null}
        {dayRuns(rows).map((run) =>
          run.tickets ? (
            <div
              key={run.rows[0]!.key}
              role="list"
              className="fr:flex fr:flex-col fr:gap-2.5"
            >
              {run.rows.map((row) => (
                <EventTicket key={row.key} row={row} menu={menu} />
              ))}
            </div>
          ) : (
            <Group key={run.rows[0]!.key}>
              {run.rows.map((row) => (
                <ScheduleTaskRow key={row.key} row={row} />
              ))}
            </Group>
          ),
        )}
      </div>
    ) : birthdays.length === 0 ? (
      empty !== undefined && !waiting ? (
        empty
      ) : (
        <Group>
          <EmptyLine waiting={waiting}>{CALENDAR_WORDS.nothingToday}</EmptyLine>
        </Group>
      )
    ) : null;

  if (!showHeading) {
    return (
      <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-2">
        {above}
        {content}
      </div>
    );
  }

  return (
    <DaySection
      heading={entry.heading}
      date={entry.date}
      current={isToday}
      above={above}
    >
      {content}
    </DaySection>
  );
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
  onOverdue,
  onNew,
  unmet,
}: {
  data: CalendarData;
  now: Date;
  onOverdue: () => void;
  /** New event, for someone who may make one, and why it can't be pressed. */
  onNew?: () => void;
  unmet?: string | null;
}) {
  const schedule = useCalendarSchedule(data, now);
  // An event row's right click is the event's own ⋯ (#7897).
  const menu = useEventMenu();
  const today = localIsoDate(now);
  if (!data.tasksLoading && nothingOnSchedule(schedule)) {
    const clear = clearCalendarFilters(data);
    return clear ? (
      <NothingFound
        query=""
        line={CALENDAR_WORDS.nothingFits}
        label={CALENDAR_WORDS.clearFilters}
        onClear={clear}
      />
    ) : (
      <EmptyPlace place="calendar" onAdd={onNew} unmet={unmet} />
    );
  }
  return (
    <TaskMenuHost>
      <DayList label={CALENDAR_WORDS.schedule}>
        {menu.dialogs}
        {schedule.days.map((entry) => {
          const isToday = entry.day === today;
          return (
            <ScheduleDayView
              key={entry.day}
              entry={entry}
              isToday={isToday}
              overdue={isToday ? schedule.overdue : null}
              onOverdue={onOverdue}
              waiting={data.tasksLoading}
              menu={menu}
            />
          );
        })}
        {schedule.earlier.length > 0 ? (
          <>
            <SectionHeader title={CALENDAR_WORDS.earlier} />
            {schedule.earlier.map((entry) => (
              <ScheduleDayView key={entry.day} entry={entry} menu={menu} />
            ))}
          </>
        ) : null}
      </DayList>
    </TaskMenuHost>
  );
}

/**
 * An event's ticket: a link to the event beside the list, and its right click
 * the event's own menu (#7897). The phone's twin is in its own
 * `schedule-view.tsx`.
 */
function EventTicket({
  row,
  menu,
}: {
  row: EventRow;
  menu: ReturnType<typeof useEventMenu>;
}) {
  const current = row.event.id === useEventPanel();
  const href = useEventPanelHref()(row.event);
  const ticket = (
    <div role="listitem" aria-current={current ? "true" : undefined}>
      <Link
        href={href}
        aria-label={eventTicketLabel(row)}
        className={cn(
          "fr:block fr:rounded-control fr:no-underline fr:transition-opacity fr:active:opacity-pressed",
          current && "fr:ring-2 fr:ring-text",
          FOCUS_CLASS,
        )}
      >
        <Ticket {...eventTicket(row)} />
      </Link>
    </div>
  );
  // A council's event is the council's to change, so it has no menu.
  return row.event.council ? (
    ticket
  ) : (
    <ContextMenu
      entries={() => menu.entriesFor(row.event)}
      label={moreLabel(row.event.name)}
    >
      {ticket}
    </ContextMenu>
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
  const hrefOf = useTaskPanelHref();
  const taskId = calendarTaskOpenId(row.task);
  const menu = useTaskRowMenu({
    taskId: target?.taskId,
    title: row.task.title,
    group: target?.group ?? false,
  });
  return (
    <Row
      lead={
        <TaskCircle overdue={row.due === "late"} today={row.due === "today"} />
      }
      title={row.task.title}
      meta={row.meta}
      href={taskId ? hrefOf(taskId) : undefined}
      current={taskId !== undefined && taskId === openTaskId}
      {...menu}
    />
  );
}
