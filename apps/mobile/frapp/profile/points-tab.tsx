import { StyleSheet, Text, View } from "react-native";
import { standingPlace, useActivityStanding, useMyPoints } from "@repo/hooks";
import {
  PROFILE_RECORDS_WORDS as WORDS,
  pointsRecord,
} from "@repo/hooks/profile-records";
import { color, size, space, text } from "../theme";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { usePointWords } from "@repo/hooks/use-point-words";

/**
 * Your Profile's Points tab on the phone (#6454 step 3D6, #7438; R9bRecord,
 * R9bPhones): web's `apps/web/frapp/profile/points-tab.tsx`, in its order
 * and words. Your points this semester, your place where the standing
 * gives it to you, then every line behind the number, newest first.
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
      <View style={styles.inset}>
        <ErrorCard
          title={WORDS.pointsFailed(words)}
          error={points.error}
          onRetry={() => void points.refetch()}
          retrying={points.isFetching}
        />
      </View>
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
    <View style={styles.body}>
      <View style={styles.inset}>
        <Text style={styles.total}>
          <Text style={styles.figure}>
            {record.balance.toLocaleString("en-US")}
          </Text>
          <Text
            style={styles.unit}
          >{` ${WORDS.pointsUnit(record.balance, words)}`}</Text>
        </Text>
        <Text style={styles.meta}>
          {WORDS.thisSemester}
          {place ? (
            <Text accessibilityLabel={place.spoken}>{` · ${place.text}`}</Text>
          ) : null}
        </Text>
      </View>
      <View>
        <SectionHeader
          title={WORDS.history}
          count={record.lines.length > 0 ? record.lines.length : undefined}
        />
        {record.lines.length === 0 ? (
          <EmptyLine line={WORDS.noPoints(words)} />
        ) : (
          <Group>
            {record.lines.map((line) => (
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
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  inset: { paddingHorizontal: size.screenInset },
  total: { color: color.text },
  figure: { ...text("displayLarge", "light"), color: color.text },
  unit: { ...text("label"), color: color.textMuted },
  meta: { ...text("meta"), color: color.textMuted },
  amount: {
    ...text("label", "semibold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
});
