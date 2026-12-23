"use client";

import { DIRECTORY_WORDS as WORDS } from "@repo/hooks/directory-page";
import { Group } from "../ui/row";
import {
  Skeleton,
  SkeletonControl,
  SkeletonRow,
  SkeletonWords,
} from "../ui/states";

const NAMES = ["medium", "short", "medium", "long", "short", "medium"] as const;

/**
 * The Directory's list while it loads. `wide` is its one-line rows under
 * their column headings, as `MemberRows` draws them.
 */
export function DirectoryBars({ wide }: { wide: boolean }) {
  return (
    <Skeleton
      label={WORDS.loading}
      className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1"
    >
      {wide ? (
        <div aria-hidden="true" className="fr:px-control-inset">
          <SkeletonWords size="meta" width="short" />
        </div>
      ) : null}
      <Group>
        {NAMES.map((width, row) => (
          <SkeletonRow key={row} meta={!wide} width={width} />
        ))}
      </Group>
    </Skeleton>
  );
}

/** The Directory's page before its code is in: its search over its list. */
export function DirectoryPageBars() {
  return (
    <>
      <SkeletonControl className="fr:w-full" />
      <DirectoryBars wide />
    </>
  );
}
