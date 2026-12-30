"use client";

import { useCouncilMatches } from "@repo/hooks/use-council-officers";
import {
  CHAPTER_AFFILIATIONS_COPY,
  COUNCIL_OFFICERS_WORDS as WORDS,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { ViewOnly } from "@repo/ui/web/locked";
import { MultiPicker } from "@repo/ui/web/picker";
import { Group } from "@repo/ui/web/group";
import { Row, RowValue } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/web/skeleton";
import { tellAs } from "@repo/ui/web/toast";

/**
 * Which of the chapter's roles do each job its council looks for (#8921),
 * under Councils on School and council, once it is in one. Each tick saves,
 * and the row says who the council then sees. QuickBooks matches a file's
 * columns to its own the same way: its field, then a picker of yours. The
 * phone's: `apps/mobile/frapp/settings/council-matches.tsx`.
 */
export function CouncilMatches({
  alone = false,
}: {
  /** On a page of its own (Needs you opens it), never left blank. */
  alone?: boolean;
}) {
  const { query, answers, jobs, read, title, toggle } = useCouncilMatches(
    tellAs("council-matches: line"),
  );
  const { isOffline } = useNetwork();
  if (query.isError && !query.data) {
    return (
      <ErrorCard
        title={WORDS.matchLoadFailed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }
  if (query.data && !read)
    return alone ? (
      <EmptyLine line={CHAPTER_AFFILIATIONS_COPY.confirmSchoolFirst} />
    ) : null;
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader title={title} action={answers ? null : <ViewOnly />} />
      {query.data ? (
        <Group>
          {jobs.map((row) => (
            <Row
              key={row.job}
              title={row.job}
              meta={row.people}
              // A long role drops under the job in a narrow window.
              trailingFolds
              trailing={
                answers ? (
                  <MultiPicker<string>
                    label={row.job}
                    shown={row.shown}
                    placeholder={WORDS.choose}
                    disabled={isOffline}
                    align="end"
                    options={row.options}
                    picked={(value) =>
                      row.options.some(
                        (option) => option.value === value && option.picked,
                      )
                    }
                    onToggle={(value) => toggle(row.job, value)}
                  />
                ) : (
                  <RowValue>{row.shown ?? WORDS.states.open}</RowValue>
                )
              }
            />
          ))}
        </Group>
      ) : (
        <Skeleton label={WORDS.matchLoading}>
          <Group>
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
          </Group>
        </Skeleton>
      )}
    </section>
  );
}
