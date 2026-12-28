"use client";

import { Group } from "@repo/ui/web/group";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
  SkeletonWords,
} from "@repo/ui/web/skeleton";

/** One record while it loads (an event, a task): its head over its first section. */
export function RecordBars({ label }: { label: string }) {
  return (
    <Skeleton label={label} className="fr:flex fr:flex-col fr:gap-6">
      <div aria-hidden="true" className="fr:flex fr:flex-col fr:gap-1">
        <SkeletonWords size="label" width="short" />
        <SkeletonWords size="display" width="long" />
        <SkeletonWords />
        <SkeletonWords size="label" width="short" />
      </div>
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
