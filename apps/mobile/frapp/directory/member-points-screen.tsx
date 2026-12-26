import { StyleSheet, Text } from "react-native";
import { DIRECTORY_WORDS as WORDS, useDirectory } from "@repo/hooks";
import { directoryModulesOn } from "@repo/hooks/directory-views";
import { useMemberPointsHistory } from "@repo/hooks/member-page";
import { POINTS_LEDGER_WORDS } from "@repo/hooks/points-tools";
import { PROFILE_RECORDS_WORDS } from "@repo/hooks/profile-records";
import { usePointWords } from "@repo/hooks/use-point-words";
import { color, text } from "@repo/theme/phone";
import { useChapterModules } from "../chat/chapter-modules";
import { EmptyPlace } from "../ui/empty-place";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";

/**
 * Another member's points this semester, every line behind their number
 * (R15Profile; #7439), for an officer who reads the ledger. Adjust is in
 * their page's "...".
 */
export function MemberPointsScreen({ userId }: { userId: string }) {
  const modules = useChapterModules();
  const dir = useDirectory({
    list: "actives",
    sort: null,
    ...directoryModulesOn(modules),
  });
  const words = usePointWords();
  const { refused, read, lines } = useMemberPointsHistory(userId, true);
  return (
    <Screen
      refreshable
      header={
        <Header title={WORDS.points(words)} line={dir.rowFor(userId)?.name} />
      }
    >
      {refused ? (
        <EmptyLine line={POINTS_LEDGER_WORDS.cantView(words)} />
      ) : read.isError && read.data === undefined ? (
        <ErrorCard
          title={PROFILE_RECORDS_WORDS.theirPointsFailed(words)}
          error={read.error}
          onRetry={() => void read.refetch()}
          retrying={read.isFetching}
        />
      ) : read.data === undefined ? (
        <Skeleton label={PROFILE_RECORDS_WORDS.theirPointsLoading(words)}>
          <SkeletonRow lead="none" size="base" meta />
          <SkeletonRow lead="none" size="base" meta />
        </Skeleton>
      ) : lines.length === 0 ? (
        <Group>
          <EmptyPlace place="pointsHistory" />
        </Group>
      ) : (
        <>
          <SectionHeader
            title={PROFILE_RECORDS_WORDS.thisSemester}
            count={lines.length}
          />
          <Group>
            {lines.map((line) => (
              <Row
                key={line.id}
                size="base"
                title={line.title}
                meta={line.meta || undefined}
                label={line.spoken}
                trailing={<Text style={styles.amount}>{line.amount}</Text>}
              />
            ))}
          </Group>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  amount: {
    ...text("label", "semibold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
});
