"use client";

import { standingPlace, useActivityStanding, useMyPoints } from "@repo/hooks";
import { onFirstTry } from "@repo/hooks/first-try";
import {
  PROFILE_RECORDS_WORDS as WORDS,
  RECORD_COLORS,
  pointsRecord,
  pointsTally,
} from "@repo/hooks/profile-records";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { SectionHeader } from "@repo/ui/web/section-header";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow, SkeletonTicket } from "@repo/ui/web/skeleton";
import { usePointWords } from "@repo/hooks/use-point-words";
import { Tally } from "@repo/ui/web/tally";
import { PointLines } from "./point-lines";

/**
 * Your points: the number and your place on a card, then every line behind
 * the number, newest first. Your place in the chapter shows only where the
 * standing already gives it to you (a rank, at more than zero points), never
 * one worked out here.
 *
 * The phone's `frapp/profile/points-page.tsx` draws the same, in this order.
 */
export function PointsPage({
  hoursOpen,
}: {
  /** The chapter has service hours on, so an entry points were for opens. */
  hoursOpen: boolean;
}) {
  const points = useMyPoints("semester");
  const standing = useActivityStanding();
  const words = usePointWords();
  const record = pointsRecord(points.data, new Date(), words);
  const place = standing.data?.points
    ? standingPlace(standing.data.points)
    : null;

  if (points.isError && points.data === undefined) {
    return (
      <ErrorCard
        title={WORDS.pointsFailed(words)}
        error={points.error}
        onRetry={() => void points.refetch()}
        retrying={points.isFetching}
      />
    );
  }
  if (record.balance === null || onFirstTry(standing)) {
    return (
      <Skeleton label={WORDS.loadingPoints(words)}>
        <SkeletonTicket />
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
      </Skeleton>
    );
  }

  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <Tally
        color={RECORD_COLORS.points}
        {...pointsTally(record.balance, place, words)}
      />
      {record.lines.length === 0 ? (
        <EmptyPlace place="points" />
      ) : (
        <section
          aria-label={WORDS.history}
          className="fr:flex fr:flex-col fr:gap-1"
        >
          <SectionHeader title={WORDS.history} count={record.lines.length} />
          <PointLines lines={record.lines} opensService={hoursOpen} />
        </section>
      )}
    </div>
  );
}
