import { standingPlace, useActivityStanding, useMyPoints } from "@repo/hooks";
import { onFirstTry } from "@repo/hooks/first-try";
import {
  PROFILE_RECORDS_WORDS as WORDS,
  RECORD_COLORS,
  pointsRecord,
  pointsTally,
} from "@repo/hooks/profile-records";
import { usePointWords } from "@repo/hooks/use-point-words";
import { space } from "@repo/theme/phone";
import { pointsTitle } from "@repo/validation";
import { Tally } from "@repo/ui/phone/tally";
import { StyleSheet, View } from "react-native";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow, SkeletonTicket } from "@repo/ui/phone/skeleton";
import { PointLines } from "./point-lines";
import { RecordPage } from "./record-page";

/**
 * Your points, on web and the phone alike
 * (`apps/web/frapp/profile/points-page.tsx`): the number and your place on a
 * card, then every line behind the number, newest first.
 */
export function PointsPage({ onBack }: { onBack: () => void }) {
  const words = usePointWords();
  return (
    <RecordPage title={pointsTitle(words)} onBack={onBack}>
      <PointsRecord />
    </RecordPage>
  );
}

function PointsRecord() {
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
        <SkeletonRow lead="thing" meta />
        <SkeletonRow lead="thing" meta />
      </Skeleton>
    );
  }

  return (
    <View style={styles.body}>
      <AtInset>
        <Tally
          color={RECORD_COLORS.points}
          {...pointsTally(record.balance, place, words)}
        />
      </AtInset>
      {record.lines.length === 0 ? (
        <EmptyPlace place="points" />
      ) : (
        <View>
          <SectionHeader title={WORDS.history} count={record.lines.length} />
          <PointLines lines={record.lines} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ body: { gap: space[5] } });
