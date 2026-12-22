import { SIDE_PANE_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { Skeleton, SkeletonLine } from "../ui/states";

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

/** Who can read a conversation, while it loads: the list's own rows. */
export function MembersSkeleton({ className }: { className?: string }) {
  return (
    <Skeleton
      label={SIDE_PANE_WORDS.membersLoading}
      className={cn("fr:min-h-0 fr:flex-1 fr:overflow-hidden", className)}
    >
      <div aria-hidden="true" className="fr:-mx-2">
        {WIDTHS.map((width, index) => (
          <div key={index} className={MEMBER_ROW_CLASS}>
            <span className="fr:block fr:size-face-medium fr:shrink-0 fr:rounded-full fr:bg-fill-active" />
            <SkeletonLine width={width} />
          </div>
        ))}
      </div>
    </Skeleton>
  );
}
