"use client";

import { RESOURCES_WORDS } from "@repo/hooks/resources-view";
import { Group } from "@repo/ui/web/group";
import {
  Skeleton,
  SkeletonControl,
  SkeletonHeading,
  SkeletonRow,
  SkeletonTicket,
} from "@repo/ui/web/skeleton";

/** How many rows stand in for a long list of files. */
const FILE_BARS_MOST = 12;

/** Resources while it loads: its search over what is under it. */
export function ResourcesBars({ folder = false }: { folder?: boolean }) {
  return (
    <>
      <SkeletonControl />
      {folder ? <ResourcesFileBars count={5} /> : <ResourcesTopBars />}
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
            <Group>{fileBars(5)}</Group>
          </div>
        </div>
      </div>
    </Skeleton>
  );
}

/** A list of files that is loading: `count` of them, up to a screenful. */
export function ResourcesFileBars({ count }: { count: number }) {
  return (
    <Skeleton label={RESOURCES_WORDS.loading} className="fr:shrink-0">
      <Group>{fileBars(count)}</Group>
    </Skeleton>
  );
}

/** What a search finds while it loads: files, under their word. */
export function ResourcesFoundBars() {
  return (
    <Skeleton label={RESOURCES_WORDS.loading} className="fr:shrink-0">
      <div className="fr:flex fr:flex-col fr:gap-1.5">
        <SkeletonHeading />
        <Group>{fileBars(5)}</Group>
      </div>
    </Skeleton>
  );
}

/** `count` files that are loading, as rows of a group others stand in. */
export function fileBars(count: number) {
  return Array.from({ length: Math.min(count, FILE_BARS_MOST) }, (_, row) => (
    <SkeletonRow
      key={`bar-${row}`}
      lead="file"
      width={row % 2 ? "short" : "medium"}
    />
  ));
}
