"use client";

import { RESOURCES_WORDS } from "@repo/hooks/resources-view";
import { Group } from "../ui/row";
import {
  Skeleton,
  SkeletonControl,
  SkeletonHeading,
  SkeletonRow,
} from "../ui/states";

/** Resources while it loads: its search over Changed lately and the folders. */
export function ResourcesBars() {
  return (
    <>
      <SkeletonControl size="large" className="fr:w-full" />
      <Skeleton
        label={RESOURCES_WORDS.loading}
        className="fr:flex fr:shrink-0 fr:flex-col fr:gap-4"
      >
        {[3, 4].map((rows) => (
          <div key={rows} className="fr:flex fr:flex-col fr:gap-1">
            <SkeletonHeading />
            <Group>
              {Array.from({ length: rows }, (_, row) => (
                <SkeletonRow
                  key={row}
                  lead="thing"
                  width={row % 2 ? "short" : "medium"}
                />
              ))}
            </Group>
          </div>
        ))}
      </Skeleton>
    </>
  );
}
