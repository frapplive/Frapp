"use client";

import type { ReactNode } from "react";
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
import type { PaperBox } from "@repo/hooks/paper-box";
import { moreLabel } from "@repo/validation";
import { Picture } from "@repo/ui/web/drawing";
import { Ticket } from "@repo/ui/web/ticket";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { useEventMenu } from "../events/event-menu";
import { useTaskRowMenu } from "../tasks/task-menu";
import { finishRecord, useOpenId } from "../shell/use-address";
import {
  CALENDAR_TASKS_PATH,
  calendarTasksPath,
  taskPagePath,
} from "../tasks/task-paths";
import { EmptyPlace, NothingFound } from "@repo/ui/web/empty-place";
import { ContextMenu } from "@repo/ui/web/menu";
import { CardPress } from "@repo/ui/web/card-press";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { tellNoticeAs } from "@repo/ui/web/toast";
import { useRouter } from "@repo/ui/web/page-move";
import { eventRowHref } from "./calendar-address";
import { WaitingCard } from "./waiting-card";
import { PressedTask, TaskStack } from "@repo/ui/web/task-card";
import { memberFace } from "@repo/hooks/member-face";
import { Face } from "@repo/ui/web/face";
import { DayHeading, DaySection } from "@repo/ui/web/day-section";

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
  const current =
    row.event.id === useOpenId("event", "council-visit", "council-event");
  const ticket = (
    <CardPress
      href={eventRowHref(row.event)}
      label={eventTicketLabel(row)}
      aria-current={current || undefined}
      corners="control"
      ring={current ? "current" : undefined}
    >
      <Ticket {...eventTicket(row)} />
    </CardPress>
  );
  // A council's event is the council's to change, so it has no menu.
  return row.event.council || row.event.own ? (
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

/** A task's card: opens it beside the list; a right click is its menu (#8003). */
function DayTask({ row, box }: { row: TaskRow; box: PaperBox | null }) {
  const names = useMemberDisplayNames();
  const id = calendarTaskOpenId(row.task);
  const openId = useOpenId("task");
  // Its page goes from one person's copy to the next.
  const copies =
    row.task.kind === "mine"
      ? [row.task.taskId]
      : row.task.assignees.map(({ taskId }) => taskId);
  // A card of one group's copies acts on every copy; one that merged copies
  // of different tasks by title has no menu (`calendarTaskMenuTarget`).
  const target = calendarTaskMenuTarget(row.task);
  const menu = useTaskRowMenu({
    taskId: target?.taskId,
    title: row.task.title,
    group: target?.group ?? false,
    onMarkDone: box && !box.done ? box.onPress : undefined,
  });
  const stub = calendarTaskStub(row.task);
  const [person, ...others] = "people" in stub ? stub.people : [];
  return (
    <PressedTask
      track="Calendar task"
      title={row.task.title}
      line={row.meta}
      late={row.late && !box?.done}
      box={box ?? ("box" in stub ? stub.box : null)}
      icon={"people"}
      lead={
        person && others.length === 0 ? (
          <Face size="medium" {...memberFace(names, person)} />
        ) : undefined
      }
      href={id && taskPagePath(id)}
      current={openId !== null && copies.includes(openId)}
      {...menu}
    />
  );
}

/** What waits on an officer: the first two, whose they are. */
export function WaitingOnYou({
  waiting,
}: {
  /** `useWaitingOnYou`. */
  waiting: readonly WaitingTask[];
}) {
  const router = useRouter();
  if (waiting.length === 0) return null;
  const first = waiting.slice(0, 2);
  return (
    <section className="fr:flex fr:flex-col fr:gap-3">
      <DayHeading
        heading={TASK_VIEW_WORDS.waitingOnYou}
        after={waiting.length}
        action={
          waiting.length > first.length ? (
            <LinkButton
              label={CALENDAR_WORDS.seeAll}
              onClick={() => router.push(CALENDAR_TASKS_PATH)}
            />
          ) : undefined
        }
      />
      <TaskStack>
        {first.map((row) => (
          <WaitingCard key={row.taskId} waiting={row} />
        ))}
      </TaskStack>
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
  const router = useRouter();
  // A plan's hold leaves nothing to tick, as on the Tasks page.
  const held = usePaidWriteHold().hold !== null;
  return (
    <DaySection heading={entry.heading} date={entry.date}>
      {overdue ? (
        <PressedTask
          track="Calendar overdue tasks"
          title={CALENDAR_WORDS.overdue(overdue.count)}
          line={overdue.line}
          late
          icon={"task"}
          onOpen={() => router.push(calendarTasksPath(overdue.whose))}
        />
      ) : null}
      {entry.rows.map((row) =>
        row.kind === "task" ? (
          <DayTask
            key={row.key}
            row={row}
            box={held ? null : boxOf(entry, row)}
          />
        ) : row.kind === "event" ? (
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
      )}
      {entry.rows.length === 0 && !overdue ? empty : null}
    </DaySection>
  );
}

/**
 * What is on, day by day, from the one picked on the wall (#9143), the
 * phone's `calendar/calendar-days.tsx` on web: a birthday as a line, a task
 * as its card with a box to tick, an event as its ticket.
 */
export function CalendarDays({
  schedule,
  taskRows,
  today,
  waiting = false,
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
  /** New event, for someone who may make one, and why it can't be pressed. */
  onNew?: () => void;
  unmet?: string | null;
  /** While filters are on (`clearCalendarFilters`). */
  onClearFilters?: () => void;
}) {
  const ticks = useDayTicks(schedule.days, taskRows, sayTicked);
  const menu = useEventMenu({
    onDeleted: (ids) => finishRecord("event", ...ids),
  });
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
    <EmptyLine line={waiting ? null : CALENDAR_WORDS.nothingToday} />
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
