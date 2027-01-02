"use client";

import type { useCouncilOfficerList } from "@repo/hooks";
import {
  COUNCIL_JOBS,
  COUNCIL_OFFICERS_WORDS as WORDS,
} from "@repo/validation";
import { useMemberAvatarPaint } from "@repo/hooks/member-avatar-paint";
import { ChapterMark, markOf } from "@repo/ui/web/chapter-mark";
import { Chip } from "@repo/ui/web/chip";
import { PersonRow } from "../events/person-press";
import { cn } from "../ui/cn";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { Face } from "@repo/ui/web/face";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";

/**
 * A council's Officers (#8921, `spec/behavior/council-officers.md`): who does
 * a job in every chapter, each opening their card, with the email Copy emails
 * takes, then the chapters with no one to write to and why. The phone's:
 * `apps/mobile/frapp/council/council-officers.tsx`.
 */
export function CouncilOfficers({
  list,
}: {
  list: ReturnType<typeof useCouncilOfficerList>;
}) {
  const { query, people, gaps } = list;
  const paint = useMemberAvatarPaint();
  if (query.isPending) {
    return (
      <Skeleton label={WORDS.loading}>
        <div className="fr:flex fr:flex-col fr:gap-1">
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
        </div>
      </Skeleton>
    );
  }
  if (query.isError && !query.data) {
    return (
      <ErrorCard
        title={WORDS.loadFailed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  if (list.empty) return <EmptyPlace place="chapters" />;
  return (
    <>
      <div
        role="group"
        aria-label={WORDS.jobs}
        className="fr:flex fr:flex-wrap fr:gap-2"
      >
        {COUNCIL_JOBS.map((job) => (
          <Chip
            label={job}
            key={job}
            track={`${WORDS.jobs}: ${job}`}
            pressed={job === list.job}
            onPress={() => list.setJob(job)}
          />
        ))}
      </div>
      {people.length > 0 ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader title={list.job} count={people.length} />
          <Group>
            {people.map((row) => (
              <PersonRow
                key={row.key}
                userId={row.userId}
                chapterId={row.chapter.id}
                known={row}
                lead={
                  <Face
                    size="medium"
                    name={row.name}
                    tint={paint(row.userId, null)}
                  />
                }
                title={row.name}
                meta={row.meta}
                // Its own line where both don't fit: an address reads whole.
                trailingFolds
                trailing={
                  <span
                    className={cn(
                      "fr:text-label fr:select-text",
                      row.shared ? "fr:text-text" : "fr:text-text-faint",
                    )}
                  >
                    {row.email}
                  </span>
                }
              />
            ))}
          </Group>
        </section>
      ) : null}
      {gaps.length > 0 ? (
        <section className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader title={WORDS.noOne} count={gaps.length} />
          <Group>
            {gaps.map((row) => (
              <Row
                key={row.key}
                emphasis="read"
                lead={<ChapterMark {...markOf(row.chapter)} size="wide" />}
                title={row.chapter.name}
                meta={row.line}
              />
            ))}
          </Group>
        </section>
      ) : null}
    </>
  );
}
