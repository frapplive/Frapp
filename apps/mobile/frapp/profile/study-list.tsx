import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { STUDY_HOURS_WORDS as WORDS } from "@repo/hooks/study-hours";
import {
  useStudyClock,
  useTakeOffStudy,
  type useMyStudyPage,
} from "@repo/hooks/study-hours-page";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { eventPath } from "../shell/places";
import { RECORD_COLORS } from "@repo/hooks/profile-records";
import { ticket } from "@repo/theme/paper";
import { color, space } from "@repo/theme/phone";
import { KindDay } from "@repo/ui/phone/kind-mark";
import { Button } from "@repo/ui/phone/button";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Plate, PlateRow } from "../ui/plate";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Symbol } from "@repo/ui/phone/symbol";
import { tellAs } from "../ui/toast";
import { TakeOffStudyDialog } from "./take-off-study";

const tell = tellAs("study-list: line");

/** What the list draws, held by the Hours page, whose switch counts it. */
export type MyStudyPage = ReturnType<typeof useMyStudyPage>;

/**
 * Your Hours page's Study list (#8758), web's in its order and words: the
 * solo timer, the next sessions a host marks you at, then this semester's.
 * The server keeps the timer's time, so the app can be closed while it runs.
 */
export function StudyList({ page }: { page: MyStudyPage }) {
  const router = useRouter();
  const off = useTakeOffStudy({ tell });
  const { query, running, next, rows } = page;

  if (query.data === undefined || page.nextComing) {
    return query.isError && query.data === undefined ? (
      <ErrorCard
        title={WORDS.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    ) : (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
      </Skeleton>
    );
  }

  return (
    <View style={styles.list}>
      {running ? (
        // Keyed by the session, so a new one starts its own clock.
        <RunningTimer
          key={running.id}
          startedAt={running.started_at}
          page={page}
        />
      ) : page.canStart ? (
        <StartTimer page={page} />
      ) : null}

      {next.length > 0 ? (
        <View>
          <SectionHeader title={WORDS.next} />
          <Group>
            {next.map((session) => (
              <Row
                key={session.id}
                track="Next study session"
                lead={
                  <KindDay color={session.color ?? "plain"} day={session.day} />
                }
                wrap
                title={session.place}
                meta={session.when}
                trailing={
                  <Symbol name="open" size="small" tint={color.textFaint} />
                }
                onOpen={() => router.push(eventPath(session.id))}
              />
            ))}
          </Group>
        </View>
      ) : null}

      {rows.length === 0 ? (
        <EmptyPlace place="study" />
      ) : (
        <View>
          <SectionHeader title={WORDS.semester} count={rows.length} />
          <Group>
            {rows.map((row) => (
              <Row
                key={row.id}
                track="Study session"
                lead={<KindDay color={RECORD_COLORS.study} day={row.day} />}
                title={row.title}
                meta={row.meta}
                label={row.spoken}
                wrap
                trailing={
                  row.eventId ? (
                    <Symbol name="open" size="small" tint={color.textFaint} />
                  ) : undefined
                }
                onOpen={
                  row.eventId
                    ? () => router.push(eventPath(row.eventId!))
                    : undefined
                }
                // Your own time is yours to take off, unless it earned points
                // under the old timer; a host's mark is theirs.
                menu={
                  row.removable
                    ? [
                        {
                          label: WORDS.takeOffThese(row.length),
                          track: WORDS.takeOff,
                          icon: "delete",
                          danger: true,
                          onSelect: () => off.ask(row),
                        },
                      ]
                    : undefined
                }
                more
              />
            ))}
          </Group>
        </View>
      )}
      <TakeOffStudyDialog off={off} />
    </View>
  );
}

/** The timer before it runs: one press starts it. */
function StartTimer({ page }: { page: MyStudyPage }) {
  const { hold } = usePaidWriteHold();
  return (
    <Group>
      <Row
        lead={<Symbol name="hours" tint={color.textMuted} />}
        title={WORDS.alone}
        trailing={
          <Button
            variant="main"
            size="small"
            label={WORDS.start}
            track="Start study timer"
            unmet={hold}
            pending={page.busy}
            onPress={page.start}
          />
        }
      />
    </Group>
  );
}

/**
 * The timer while it runs. A component of its own because it draws again
 * every second, and the list under it needn't.
 */
function RunningTimer({
  startedAt,
  page,
}: {
  startedAt: string;
  page: MyStudyPage;
}) {
  const { clock, since } = useStudyClock(startedAt, page.refresh);
  return (
    <AtInset>
      <Plate
        color={ticket[RECORD_COLORS.study].stub}
        over={WORDS.alone}
        name={(at) => (
          <Text
            {...at}
            accessibilityRole="timer"
            accessibilityLabel={`${WORDS.alone}, ${clock}, ${since}`}
            // Its digits keep their places as the seconds pass.
            style={[at.style, styles.clock]}
          >
            {clock}
          </Text>
        )}
      >
        <PlateRow label={since}>
          <Button
            variant="main"
            size="small"
            label={WORDS.stop}
            track="Stop study timer"
            pending={page.busy}
            onPress={page.stop}
          />
        </PlateRow>
      </Plate>
    </AtInset>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[4] },
  clock: { fontVariant: ["tabular-nums"] },
});
