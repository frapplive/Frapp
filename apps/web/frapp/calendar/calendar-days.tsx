"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import {
  CALENDAR_WORDS,
  calendarTaskMenuTarget,
  calendarTaskOpenId,
  dayRuns,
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
import type { PaperBox } from "@repo/hooks/paper-box";
import { moreLabel } from "@repo/validation";
import { Picture } from "@repo/ui/web/drawing";
import { layOf, type NoteLay } from "@repo/ui/web/note";
import { Ticket } from "@repo/ui/web/ticket";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { useEventMenu } from "../events/event-menu";
import { useTaskRowMenu } from "../tasks/task-menu";
import { CALENDAR_TASKS_PATH } from "../tasks/task-paths";
import { cn } from "../ui/cn";
import { DayHeading, DaySection } from "../ui/day-list";
import { EmptyPlace, NothingFound } from "../ui/empty-place";
import { Face } from "../ui/face";
import { FOCUS_CLASS } from "../ui/focus";
import { ContextMenu } from "../ui/menu";
import { PressedNote } from "../ui/notes";
import { PAPER_CLASS, PAPER_CURRENT_CLASS, PaperGrid } from "../ui/paper";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import { S } from "../ui/symbol";
import { tellNoticeAs } from "../ui/toast";
import { useCalendarMoves } from "./calendar-moves";
import {
  useEventPanel,
  useEventPanelHref,
  useTaskPanel,
  useTaskPanelHref,
} from "./calendar-panel";

const sayTicked = tellNoticeAs("calendar: ticked");

type TaskRow = Extract<ScheduleRow, { kind: "task" }>;

/**
 * An event's ticket, the phone's `EventTicket` on web: a link to the event
 * beside the list, and its right click the event's own menu (#7897).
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
    <Link
      href={href}
      aria-label={eventTicketLabel(row)}
      aria-current={current || undefined}
      className={cn(
        PAPER_CLASS,
        "fr:rounded-control",
        current && PAPER_CURRENT_CLASS,
        FOCUS_CLASS,
      )}
    >
      <Ticket {...eventTicket(row)} />
    </Link>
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

/** A task's note: opens it beside the list; a right click is its menu (#8003). */
function TaskNote({
  row,
  box,
  lay,
}: {
  row: TaskRow;
  box: PaperBox | null;
  lay: NoteLay;
}) {
  const id = calendarTaskOpenId(row.task);
  const hrefOf = useTaskPanelHref();
  const openId = useTaskPanel();
  // A note of one group's copies acts on every copy; one that merged copies
  // of different tasks by title has no menu (`calendarTaskMenuTarget`).
  const target = calendarTaskMenuTarget(row.task);
  const { menu, menuLabel } = useTaskRowMenu({
    taskId: target?.taskId,
    title: row.task.title,
    group: target?.group ?? false,
    onMarkDone: box && !box.done ? box.onPress : undefined,
  });
  return (
    <PressedNote
      track="Calendar task"
      title={row.task.title}
      line={row.meta}
      late={row.late}
      icon={S.task}
      box={box}
      lay={lay}
      menu={menu}
      menuLabel={menuLabel}
      href={id && hrefOf(id)}
      current={id !== undefined && id === openId}
    />
  );
}

/** What waits on an officer: the first two, whose they are. */
export function WaitingOnYou({
  taskRows,
}: {
  /** The tasks' own read (`useCalendarData`'s `taskRows`). */
  taskRows: unknown;
}) {
  const go = useCalendarMoves();
  const names = useMemberDisplayNames();
  const hrefOf = useTaskPanelHref();
  const openId = useTaskPanel();
  const waiting = useWaitingOnYou(taskRows);
  if (waiting.length === 0) return null;
  const first = waiting.slice(0, 2);
  return (
    <section className="fr:flex fr:flex-col fr:gap-3">
      <DayHeading
        heading={TASK_VIEW_WORDS.waitingOnYou}
        after={waiting.length}
        action={
          waiting.length > first.length ? (
            <LinkButton onClick={() => go.open(CALENDAR_TASKS_PATH)}>
              {CALENDAR_WORDS.seeAll}
            </LinkButton>
          ) : undefined
        }
      />
      <PaperGrid>
        {first.map((row, at) => (
          <PressedNote
            key={row.taskId}
            track="Calendar waiting on you"
            title={row.title}
            line={row.line}
            icon={S.task}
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
            href={hrefOf(row.taskId)}
            current={row.taskId === openId}
          />
        ))}
      </PaperGrid>
    </section>
  );
}

function Day({
  entry,
  overdue,
  boxOf,
  menu,
  empty,
}: {
  entry: ScheduleDay;
  overdue?: ScheduleOverdue | null;
  boxOf: ReturnType<typeof useDayTicks>["boxOf"];
  menu: ReturnType<typeof useEventMenu>;
  /** What a day with nothing on it shows. */
  empty?: ReactNode;
}) {
  const go = useCalendarMoves();
  // A plan's hold leaves nothing to tick, as on the Tasks page.
  const held = usePaidWriteHold().hold !== null;
  return (
    <DaySection heading={entry.heading} date={entry.date}>
      {overdue ? (
        <PressedNote
          track="Calendar overdue tasks"
          title={CALENDAR_WORDS.overdue(overdue.count)}
          line={overdue.line}
          late
          icon={S.task}
          lay={layOf(0, 1)}
          onOpen={() => go.open(CALENDAR_TASKS_PATH)}
        />
      ) : null}
      {dayRuns(entry.rows).map((run) => {
        const tasks = run.filter((row) => row.kind === "task");
        if (tasks.length > 0) {
          return (
            <PaperGrid key={tasks[0]!.key}>
              {tasks.map((row, at) => (
                <TaskNote
                  key={row.key}
                  row={row}
                  box={held ? null : boxOf(entry, row)}
                  lay={layOf(at, tasks.length)}
                />
              ))}
            </PaperGrid>
          );
        }
        return run.map((row) =>
          row.kind === "event" ? (
            <EventTicket key={row.key} row={row} menu={menu} />
          ) : row.kind === "birthday" ? (
            <p
              key={row.key}
              className="fr:m-0 fr:flex fr:items-center fr:gap-2.5 fr:text-label fr:font-medium"
            >
              <Picture name="cake" className="fr:size-control" />
              {CALENDAR_WORDS.birthday(row.birthday)}
            </p>
          ) : null,
        );
      })}
      {entry.rows.length === 0 && !overdue ? empty : null}
    </DaySection>
  );
}

/**
 * What is on, day by day, from the one picked on the wall (#9143), the
 * phone's `calendar/calendar-days.tsx` on web: a birthday as a line, a task
 * as a note with a box to tick, an event as its ticket.
 */
export function CalendarDays({
  schedule,
  taskRows,
  today,
  waiting,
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
  /** New event, for someone who may make one, and why it can't be pressed. */
  onNew?: () => void;
  unmet?: string | null;
  /** While filters are on (`clearCalendarFilters`). */
  onClearFilters?: () => void;
}) {
  const ticks = useDayTicks(schedule.days, taskRows, sayTicked);
  const menu = useEventMenu();
  const { earlier, overdue } = schedule;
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
    <EmptyLine waiting={waiting}>{CALENDAR_WORDS.nothingToday}</EmptyLine>
  );
  return (
    <>
      {ticks.days.map((entry, index) => (
        <Day
          key={entry.day}
          entry={entry}
          overdue={index === 0 ? overdue : null}
          boxOf={ticks.boxOf}
          menu={menu}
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
        <>
          <SectionHeader title={CALENDAR_WORDS.earlier} />
          {earlier.map((entry) => (
            <Day
              key={entry.day}
              entry={entry}
              boxOf={ticks.boxOf}
              menu={menu}
            />
          ))}
        </>
      ) : null}
      {menu.dialogs}
    </>
  );
}
