import { ScrollView, StyleSheet, View } from "react-native";
import type { useCouncilOfficerList } from "@repo/hooks";
import {
  COUNCIL_CHAPTERS_COPY,
  COUNCIL_JOBS,
  COUNCIL_OFFICERS_WORDS as WORDS,
} from "@repo/validation";
import { ChapterMark } from "../shell/chapter-mark";
import { size, space } from "../theme";
import { Chip } from "../ui/chip";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";

/**
 * A council's Officers on the phone (#8921): web's
 * `apps/web/frapp/council/council-officers.tsx`, its jobs in a line that
 * scrolls and each address under the person's chapter and role, where it has
 * the row's width.
 */
export function CouncilOfficers({
  list,
}: {
  list: ReturnType<typeof useCouncilOfficerList>;
}) {
  const { query, people, gaps } = list;
  if (query.isPending) {
    return (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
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
  if (list.empty) return <EmptyLine line={COUNCIL_CHAPTERS_COPY.empty} />;
  return (
    <View style={styles.sections}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel={WORDS.jobs}
        contentContainerStyle={styles.chips}
      >
        {COUNCIL_JOBS.map((job) => (
          <Chip
            key={job}
            label={job}
            track={`${WORDS.jobs}: ${job}`}
            pressed={job === list.job}
            onPress={() => list.setJob(job)}
          />
        ))}
      </ScrollView>
      {people.length > 0 ? (
        <View>
          <SectionHeader title={list.job} count={people.length} />
          <Group>
            {people.map((row) => (
              <Row
                key={row.key}
                lead={<Mark chapter={row.chapter} />}
                title={row.name}
                meta={row.meta}
                detail={row.email}
              />
            ))}
          </Group>
        </View>
      ) : null}
      {gaps.length > 0 ? (
        <View>
          <SectionHeader title={WORDS.noOne} count={gaps.length} />
          <Group>
            {gaps.map((row) => (
              <Row
                key={row.key}
                emphasis="read"
                lead={<Mark chapter={row.chapter} />}
                title={row.chapter.name}
                meta={row.line}
              />
            ))}
          </Group>
        </View>
      ) : null}
    </View>
  );
}

function Mark({
  chapter,
}: {
  chapter: { name: string; mark_text: string | null };
}) {
  return (
    <ChapterMark
      name={chapter.name}
      size="wide"
      tone="neutral"
      text={chapter.mark_text}
    />
  );
}

const styles = StyleSheet.create({
  sections: { gap: space[4] },
  chips: {
    flexDirection: "row",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
});
