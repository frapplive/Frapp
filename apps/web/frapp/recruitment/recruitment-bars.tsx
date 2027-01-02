"use client";

import { RUSH_BOARD_WORDS } from "@repo/hooks/rush-work";
import { Group } from "@repo/ui/web/group";
import { Skeleton, SkeletonRow, SkeletonWords } from "@repo/ui/web/skeleton";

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
      className="fr:-mx-1 fr:flex fr:min-h-0 fr:flex-1 fr:gap-0.5 fr:overflow-hidden"
    >
      {COLUMNS.map((cards, column) => (
        <div
          key={column}
          aria-hidden="true"
          className="fr:flex fr:min-w-board-column fr:flex-1 fr:basis-0 fr:flex-col fr:gap-2 fr:px-1"
        >
          <div className="fr:px-1">
            <SkeletonWords width="medium" />
          </div>
          {Array.from({ length: cards }, (_, card) => (
            <span
              key={card}
              className="fr:block fr:h-task-card-small fr:rounded-control fr:bg-fill-hover"
            />
          ))}
        </div>
      ))}
    </Skeleton>
  );
}
