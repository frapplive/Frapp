"use client";

import { Group } from "./row";
import { Skeleton, SkeletonHead, SkeletonHeading, SkeletonRow } from "./states";

/** One record while it loads (an event, a task): its head over its first section. */
export function RecordBars({ label }: { label: string }) {
  return (
    <Skeleton label={label} className="fr:flex fr:flex-col fr:gap-6">
      <SkeletonHead />
      <div aria-hidden="true" className="fr:flex fr:flex-col fr:gap-1">
        <SkeletonHeading />
        <Group>
          <SkeletonRow />
          <SkeletonRow width="short" />
        </Group>
      </div>
    </Skeleton>
  );
}
