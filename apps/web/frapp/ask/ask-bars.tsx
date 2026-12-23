"use client";

import { Skeleton, SkeletonLine } from "../ui/states";

/** The conversation's column, down the middle of the pane. */
export const COLUMN_CLASS = "fr:mx-auto fr:w-full fr:max-w-ask-column";

/** Frapp Intelligence while it loads: its field, at the bottom where it stays. */
export function AskBars() {
  return (
    <div className="fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:justify-end fr:px-pane-pad fr:pb-6">
      <Skeleton label="Loading Frapp Intelligence" className={COLUMN_CLASS}>
        <SkeletonLine
          width="full"
          className="fr:h-composer fr:rounded-composer"
        />
      </Skeleton>
    </div>
  );
}
