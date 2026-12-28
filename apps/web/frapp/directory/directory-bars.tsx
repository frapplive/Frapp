"use client";

import { DIRECTORY_WORDS as WORDS } from "@repo/hooks/directory-page";
import { Group } from "@repo/ui/web/group";
import {
  Skeleton,
  SkeletonControl,
  SkeletonFace,
  SkeletonHeading,
  SkeletonRow,
  SkeletonWords,
} from "@repo/ui/web/skeleton";

const NAMES = ["medium", "short", "medium", "long", "short", "medium"] as const;

/**
 * The Directory's list while it loads, under its officers where it has them
 * (`led`), as the phone's draws it. `wide` is its one-line rows under
 * their column headings, as `MemberRows` draws them.
 */
export function DirectoryBars({
  wide,
  led = false,
}: {
  wide: boolean;
  led?: boolean;
}) {
  return (
    <Skeleton
      label={WORDS.loading}
      className="fr:flex fr:shrink-0 fr:flex-col fr:gap-1"
    >
      {led ? (
        <>
          <SkeletonHeading />
          <div
            aria-hidden="true"
            className="fr:-ml-4 fr:mb-4 fr:flex fr:flex-wrap fr:gap-1"
          >
            {NAMES.slice(0, 4).map((_, at) => (
              <div key={at} className="fr:p-2">
                <div className="fr:flex fr:w-person fr:flex-col fr:items-center fr:gap-1.5">
                  <SkeletonFace size="strip" />
                  <div className="fr:self-stretch">
                    <SkeletonWords size="label" width="medium" centered />
                    <SkeletonWords size="meta" width="short" centered />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <SkeletonHeading />
        </>
      ) : null}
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
      <SkeletonControl size="base" />
      <DirectoryBars wide led />
    </>
  );
}
