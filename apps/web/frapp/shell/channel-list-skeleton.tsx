import { CHANNEL_LIST_WORDS } from "@repo/validation";
import { Skeleton, SkeletonLine } from "@repo/ui/web/skeleton";
import { LIST_HEADING_CLASS } from "./list-heading";

const ROW_CLASS =
  "fr:flex fr:w-full fr:shrink-0 fr:items-center fr:gap-2.5 fr:rounded-control fr:border-0 fr:px-3 fr:text-left fr:text-body";

/** A channel's row in the sidebar's list, loading or not. */
export const CHANNEL_ROW_BASE_CLASS = `${ROW_CLASS} fr:h-nav-row-dense`;

/** One between chapters, with who is in it under its name. */
export const SHARED_CHANNEL_ROW_BASE_CLASS = `${ROW_CLASS} fr:min-h-row-compact fr:py-1`;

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
            <div key={row} className={CHANNEL_ROW_BASE_CLASS}>
              <SkeletonLine width={width} />
            </div>
          ))}
        </div>
      ))}
    </Skeleton>
  );
}
