import { SIDE_PANE_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import {
  Skeleton,
  SkeletonControl,
  SkeletonFace,
  SkeletonHeading,
  SkeletonLine,
} from "@repo/ui/web/skeleton";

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
  held = [WIDTHS.length],
  className,
}: {
  /** The list will carry its search. */
  searchable?: boolean;
  /** How many rows stand under each heading. */
  held?: readonly number[];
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
      {searchable ? <SkeletonControl size="base" /> : null}
      {held.map((rows, heading) => (
        <div key={heading} aria-hidden="true" className="fr:-mx-2 fr:shrink-0">
          <div className="fr:px-2">
            <SkeletonHeading />
          </div>
          {Array.from({ length: rows }, (_, index) => (
            <div key={index} className={MEMBER_ROW_CLASS}>
              <SkeletonFace />
              <SkeletonLine width={WIDTHS[index % WIDTHS.length]} />
            </div>
          ))}
        </div>
      ))}
    </Skeleton>
  );
}
