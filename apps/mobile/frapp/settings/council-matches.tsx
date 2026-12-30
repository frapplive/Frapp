import { useCouncilMatches } from "@repo/hooks/use-council-officers";
import {
  CHAPTER_AFFILIATIONS_COPY,
  COUNCIL_OFFICERS_WORDS as WORDS,
} from "@repo/validation";
import { StyleSheet, View } from "react-native";
import { useConnection } from "@/lib/connection/use-connection";
import { size, space } from "@repo/theme/phone";
import { ViewOnly } from "@repo/ui/phone/locked";
import { MultiPicker } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { tellAs } from "@repo/ui/phone/toast";

/**
 * Which of the chapter's roles do each job its council looks for (#8921),
 * under Councils on School and council, once it is in one. Each tick saves,
 * and the row says who the council then sees. QuickBooks matches a file's
 * columns to its own the same way: its field, then a picker of yours. Web's:
 * `apps/web/frapp/settings/council-matches.tsx`.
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
  const { isOffline } = useConnection();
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
    <View style={styles.section}>
      <SectionHeader
        title={title}
        action={answers ? undefined : <ViewOnly />}
      />
      {query.data ? (
        <Group>
          {jobs.map((row) => (
            <Row
              key={row.job}
              size="base"
              title={row.job}
              wrap
              meta={row.people}
              value={answers ? undefined : (row.shown ?? WORDS.states.open)}
              trailing={
                answers ? (
                  <View style={styles.picker}>
                    <MultiPicker<string>
                      size="small"
                      label={row.job}
                      shown={row.shown}
                      placeholder={WORDS.choose}
                      disabled={isOffline}
                      options={row.options}
                      picked={(value) =>
                        row.options.some(
                          (option) => option.value === value && option.picked,
                        )
                      }
                      onToggle={(value) => toggle(row.job, value)}
                    />
                  </View>
                ) : undefined
              }
            />
          ))}
        </Group>
      ) : (
        <Skeleton label={WORDS.matchLoading}>
          <Group>
            <SkeletonRow lead="none" size="base" />
            <SkeletonRow lead="none" size="base" />
            <SkeletonRow lead="none" size="base" />
          </Group>
        </Skeleton>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[1] },
  picker: { maxWidth: size.rowPicker },
});
