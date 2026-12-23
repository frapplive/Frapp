"use client";

import { MINUTES_PAGE_COPY } from "@repo/validation";
import { Group } from "../ui/row";
import {
  Skeleton,
  SkeletonControl,
  SkeletonHeading,
  SkeletonRow,
} from "../ui/states";

/**
 * An event's tabs while its minutes are read, once it is over: posted
 * minutes change which tabs there are and which one opens, so they land with
 * the tabs instead of moving them.
 */
export function MinutesBars() {
  return (
    <Skeleton
      label={MINUTES_PAGE_COPY.loading}
      className="fr:flex fr:flex-col fr:gap-4"
    >
      <SkeletonControl className="fr:w-full" />
      <div aria-hidden="true" className="fr:flex fr:flex-col fr:gap-1">
        <SkeletonHeading />
        <Group>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" width="short" />
        </Group>
      </div>
    </Skeleton>
  );
}
