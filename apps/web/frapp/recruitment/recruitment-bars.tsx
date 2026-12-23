"use client";

import { RUSH_BOARD_WORDS } from "@repo/hooks/rush-work";
import { Group } from "../ui/row";
import { Skeleton, SkeletonRow, SkeletonWords } from "../ui/states";

/** Cards in each column, the first stage fullest. */
const COLUMNS = [3, 2, 2, 1] as const;

/** Recruitment while it loads: the board's columns, or the list's rows. */
export function RecruitmentBars({ list = false }: { list?: boolean }) {
  if (list) {
    return (
      <Skeleton label={RUSH_BOARD_WORDS.loading}>
        <Group>
          <SkeletonRow />
          <SkeletonRow width="short" />
          <SkeletonRow />
          <SkeletonRow width="short" />
        </Group>
      </Skeleton>
    );
  }
  return (
    <Skeleton
      label={RUSH_BOARD_WORDS.loading}
      className="fr:flex fr:min-h-0 fr:flex-1 fr:gap-2.5 fr:overflow-hidden"
    >
      {COLUMNS.map((cards, column) => (
        <div
          key={column}
          aria-hidden="true"
          className="fr:flex fr:min-w-board-column fr:flex-1 fr:basis-0 fr:flex-col fr:gap-2"
        >
          <div className="fr:px-1">
            <SkeletonWords size="label" width="medium" />
          </div>
          {Array.from({ length: cards }, (_, card) => (
            <div
              key={card}
              className="fr:rounded-group fr:border fr:border-line fr:bg-raised fr:px-3 fr:py-2.5"
            >
              <SkeletonWords size="label" width="long" />
              <SkeletonWords size="meta" width="medium" />
            </div>
          ))}
        </div>
      ))}
    </Skeleton>
  );
}
