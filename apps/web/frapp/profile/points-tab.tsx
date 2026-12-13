"use client";

import { standingPlace, useActivityStanding, useMyPoints } from "@repo/hooks";
import {
  PROFILE_RECORDS_WORDS as WORDS,
  pointsRecord,
} from "@repo/hooks/profile-records";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { usePointWords } from "@repo/hooks/use-point-words";

/**
 * Your Profile's Points tab (#6454 step 3D6, #7438; R9bRecord): your points
 * this semester, then every line behind the number, newest first: what it
 * was for, its kind and day, and what it added or took away. Your place in
 * the chapter shows only where the standing already gives it to you (a rank,
 * at more than zero points), never one worked out here.
 *
 * The phone's `frapp/profile/points-tab.tsx` draws the same, in this order.
 */
export function PointsTab() {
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
  if (record.balance === null) {
    return (
      <Skeleton label={WORDS.loadingPoints(words)}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Skeleton>
    );
  }

  return (
    <div className="fr:flex fr:flex-col fr:gap-4">
      <div>
        <p className="fr:m-0 fr:flex fr:items-baseline fr:gap-2">
          <span className="fr:text-display-large fr:tabular-nums fr:text-text">
            {record.balance.toLocaleString("en-US")}
          </span>
          <span className="fr:text-label fr:text-text-muted">
            {WORDS.pointsUnit(record.balance, words)}
          </span>
        </p>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {WORDS.thisSemester}
          {place ? (
            <span aria-label={place.spoken}> · {place.text}</span>
          ) : null}
        </p>
      </div>
      <section
        aria-label={WORDS.history}
        className="fr:flex fr:flex-col fr:gap-1"
      >
        <SectionHeader
          title={WORDS.history}
          count={record.lines.length > 0 ? record.lines.length : undefined}
        />
        {record.lines.length === 0 ? (
          <EmptyLine>{WORDS.noPoints(words)}</EmptyLine>
        ) : (
          <Group aria-label={WORDS.history}>
            {record.lines.map((line) => (
              <Row
                key={line.id}
                title={line.title}
                meta={line.meta || undefined}
                trailing={
                  <span
                    aria-label={line.spoken}
                    className="fr:text-label fr:font-semibold fr:tabular-nums fr:text-text"
                  >
                    {line.amount}
                  </span>
                }
              />
            ))}
          </Group>
        )}
      </section>
    </div>
  );
}
