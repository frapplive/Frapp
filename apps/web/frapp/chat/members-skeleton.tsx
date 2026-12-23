import { SIDE_PANE_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import {
  Skeleton,
  SkeletonControl,
  SkeletonFace,
  SkeletonLine,
  SkeletonWords,
} from "../ui/states";

/** A member's row: their face, then their name over their title. */
export const MEMBER_ROW_CLASS =
  "fr:flex fr:min-h-row-compact fr:items-center fr:gap-3 fr:px-2 fr:py-1";

const WIDTHS = [
  "medium",
  "short",
  "medium",
  "long",
  "medium",
  "short",
  "medium",
  "medium",
] as const;

/** Who can read a conversation, while it loads: its search, then the list's own rows. */
export function MembersSkeleton({
  searchable = false,
  className,
}: {
  /** The list will carry its search. */
  searchable?: boolean;
  className?: string;
}) {
  return (
    <Skeleton
      label={SIDE_PANE_WORDS.membersLoading}
      className={cn(
        "fr:flex fr:min-h-0 fr:flex-1 fr:flex-col fr:gap-3 fr:overflow-hidden",
        className,
      )}
    >
      {searchable ? <SkeletonControl className="fr:w-full" /> : null}
      <div aria-hidden="true" className="fr:-mx-2">
        <div className="fr:px-2 fr:pb-1">
          <SkeletonWords size="label" width="short" />
        </div>
        {WIDTHS.map((width, index) => (
          <div key={index} className={MEMBER_ROW_CLASS}>
            <SkeletonFace />
            <SkeletonLine width={width} />
          </div>
        ))}
      </div>
    </Skeleton>
  );
}
