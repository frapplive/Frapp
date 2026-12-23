"use client";

import { CALENDAR_WORDS } from "@repo/hooks/calendar-view";
import { TASK_VIEW_WORDS } from "@repo/hooks/calendar-task-view";
import { Group } from "../ui/row";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";

/** Rows on each day, today first. */
const DAYS = [2, 1, 2] as const;

/** Schedule while it loads: each day's name in its column, its rows beside. */
export function ScheduleBars() {
  return (
    <Skeleton
      label={CALENDAR_WORDS.loading}
      className="fr:flex fr:flex-col fr:gap-5"
    >
      {DAYS.map((rows, day) => (
        <div key={day} aria-hidden="true" className="fr:flex">
          <div className="fr:flex fr:w-day-column fr:shrink-0 fr:flex-col fr:gap-2 fr:pt-4">
            <SkeletonLine width="medium" />
            <SkeletonLine width="long" size="meta" />
          </div>
          <Group className="fr:min-w-0 fr:flex-1">
            {Array.from({ length: rows }, (_, row) => (
              <SkeletonRow
                key={row}
                lead="time"
                width={row === 0 ? "medium" : "short"}
              />
            ))}
          </Group>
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
