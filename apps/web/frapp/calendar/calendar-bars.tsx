"use client";

import { CALENDAR_WORDS } from "@repo/hooks/calendar-view";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import { cn } from "../ui/cn";
import { DAY_CLASS, DAY_NAME_CLASS, DAYS_CLASS } from "../ui/day-list";
import { Group } from "../ui/row";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonLine,
  SkeletonRow,
  SkeletonTicket,
} from "../ui/states";

/** Tickets on each day, today first. */
const DAYS = [2, 1, 2] as const;

/** Schedule while it loads: each day's name in its column, its tickets beside. */
export function ScheduleBars() {
  return (
    <Skeleton label={CALENDAR_WORDS.loading} className={DAYS_CLASS}>
      {DAYS.map((tickets, day) => (
        <div key={day} aria-hidden="true" className={DAY_CLASS}>
          <div
            className={cn(
              DAY_NAME_CLASS,
              "fr:flex fr:flex-col fr:gap-2 fr:@day-beside/days:pt-4",
            )}
          >
            <SkeletonLine width="medium" />
            <SkeletonLine width="long" size="meta" />
          </div>
          <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-2.5">
            {Array.from({ length: tickets }, (_, ticket) => (
              <SkeletonTicket key={ticket} next={day + ticket === 0} />
            ))}
          </div>
        </div>
      ))}
    </Skeleton>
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
