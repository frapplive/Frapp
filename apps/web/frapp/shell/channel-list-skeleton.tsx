import { CHANNEL_LIST_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { Skeleton, SkeletonLine } from "../ui/states";
import { LIST_HEADING_CLASS } from "./list-heading";

/** A channel's row in the sidebar's list, loading or not. */
export const CHANNEL_ROW_BASE_CLASS =
  "fr:flex fr:h-nav-row-dense fr:w-full fr:shrink-0 fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-control fr:border-0 fr:px-3 fr:text-left fr:text-body";

/** Two categories, as wide as a channel's name tends to be. */
const SHAPES = [
  ["medium", "short", "medium"],
  ["medium", "long"],
] as const;

/**
 * The sidebar's channel list while it loads: headings and rows at the
 * list's own heights, so the names land on their bars.
 */
export function ChannelListSkeleton() {
  return (
    <Skeleton
      label={CHANNEL_LIST_WORDS.loading}
      className="fr:flex fr:flex-col fr:overflow-hidden"
    >
      {SHAPES.map((rows, index) => (
        <div key={index} aria-hidden="true">
          <div className={LIST_HEADING_CLASS}>
            <SkeletonLine width="short" size="meta" />
          </div>
          {rows.map((width, row) => (
            <div
              key={row}
              className={cn(CHANNEL_ROW_BASE_CLASS, "fr:cursor-default")}
            >
              <SkeletonLine width={width} />
            </div>
          ))}
        </div>
      ))}
    </Skeleton>
  );
}
