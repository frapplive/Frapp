"use client";

import { RESOURCES_WORDS } from "@repo/hooks/resources-view";
import { Group } from "../ui/row";
import {
  Skeleton,
  SkeletonControl,
  SkeletonHeading,
  SkeletonRow,
  SkeletonTicket,
} from "../ui/states";

/** Resources while it loads: its search over what is under it. */
export function ResourcesBars({ folder = false }: { folder?: boolean }) {
  return (
    <>
      <SkeletonControl size="large" className="fr:w-full" />
      {folder ? (
        <Skeleton label={RESOURCES_WORDS.loading} className="fr:shrink-0">
          <FileBars />
        </Skeleton>
      ) : (
        <ResourcesTopBars />
      )}
    </>
  );
}

/** What is under the search on Resources' own page: the last meeting, the files. */
export function ResourcesTopBars() {
  return (
    <Skeleton label={RESOURCES_WORDS.loading} className="fr:shrink-0">
      <div className="fr:@container">
        <div className="fr:grid fr:grid-cols-1 fr:items-start fr:gap-7 fr:@two-up:grid-cols-2">
          <div className="fr:flex fr:flex-col fr:gap-1.5">
            <SkeletonHeading />
            <SkeletonTicket meeting />
          </div>
          <div className="fr:flex fr:flex-col fr:gap-1.5">
            <SkeletonHeading />
            <FileBars />
          </div>
        </div>
      </div>
    </Skeleton>
  );
}

function FileBars() {
  return (
    <Group>
      {Array.from({ length: 5 }, (_, row) => (
        <SkeletonRow
          key={row}
          lead="thing"
          width={row % 2 ? "short" : "medium"}
        />
      ))}
    </Group>
  );
}
