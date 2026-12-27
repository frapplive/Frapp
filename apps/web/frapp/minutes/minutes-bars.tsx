import { MINUTES_PAGE_COPY } from "@repo/validation";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonTasks,
  SkeletonTicket,
  SkeletonWords,
} from "@repo/ui/web/skeleton";
import { MinutesColumns } from "./minutes-columns";

/**
 * Minutes while they are read: In short, then a card. With their ticket over
 * them on a page of their own, and under the event's own on its page.
 */
export function MinutesBars({ ticket = false }: { ticket?: boolean }) {
  return (
    <Skeleton
      label={MINUTES_PAGE_COPY.loading}
      className="fr:flex fr:flex-col fr:gap-6"
    >
      {ticket ? <SkeletonTicket next /> : null}
      <MinutesColumns
        first={
          <div className={PART_CLASS}>
            <SkeletonHeading />
            <SkeletonWords width="long" />
            <SkeletonWords />
          </div>
        }
        side={
          <div className={PART_CLASS}>
            <SkeletonHeading />
            <SkeletonTasks count={1} />
          </div>
        }
      />
    </Skeleton>
  );
}

const PART_CLASS = "fr:flex fr:flex-col fr:gap-2";
