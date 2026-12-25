"use client";

import { CALENDAR_WORDS } from "@repo/hooks/calendar-view";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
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
    <Skeleton
      label={CALENDAR_WORDS.loading}
      className="fr:flex fr:flex-col fr:gap-6"
    >
      {DAYS.map((tickets, day) => (
        <div
          key={day}
          aria-hidden="true"
          className="fr:flex fr:flex-col fr:gap-2.5"
        >
          <SkeletonHeading />
          {Array.from({ length: tickets }, (_, ticket) => (
            <SkeletonTicket key={ticket} next={day + ticket === 0} />
          ))}
        </div>
      ))}
    </Skeleton>
  );
}

/** Calendar before its code is in: the wall's place, and the days. */
export function CalendarBars() {
  return (
    <div className="fr:flex fr:items-start fr:gap-6">
      <span
        aria-hidden="true"
        className="fr:block fr:aspect-square fr:w-wall fr:shrink-0 fr:rounded-group fr:bg-fill-hover fr:max-narrow:hidden"
      />
      <div className="fr:min-w-0 fr:flex-1">
        <DayBars />
      </div>
    </div>
  );
}

/** Tasks while they load: a section's name over its rows. */
export function TasksBars() {
  return (
    <Skeleton
      label={TASK_VIEW_WORDS.loading}
      className="fr:flex fr:flex-col fr:gap-2"
    >
      <SkeletonHeading />
      <Group>
        <SkeletonRow lead="circle" width="long" />
        <SkeletonRow lead="circle" />
        <SkeletonRow lead="circle" width="long" />
      </Group>
    </Skeleton>
  );
}
