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
import { color, radius, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { EventDot } from "../ui/chip";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Symbol } from "../ui/symbol";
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

  if (query.data === undefined) {
    return query.isError ? (
      <ErrorCard
        title={WORDS.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    ) : (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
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
                  session.color ? <EventDot type={session.color} /> : undefined
                }
                title={session.when}
                meta={session.place}
                trailing={
                  <Symbol name="open" size="small" tint={color.textFaint} />
                }
                onOpen={() => router.push(eventPath(session.id))}
              />
            ))}
          </Group>
        </View>
      ) : null}

      <View>
        <SectionHeader
          title={WORDS.semester}
          count={rows.length > 0 ? rows.length : undefined}
        />
        {rows.length === 0 ? (
          <EmptyLine line={WORDS.none} />
        ) : (
          <Group>
            {rows.map((row) => (
              <Row
                key={row.id}
                track="Study session"
                title={row.title}
                meta={row.meta}
                label={row.spoken}
                wrap
                trailing={
                  <>
                    <Text style={styles.length}>{row.length}</Text>
                    {row.eventId ? (
                      // As wide as the "..." of the rows beside it, so the
                      // lengths line up.
                      <View style={styles.opens}>
                        <Symbol
                          name="open"
                          size="small"
                          tint={color.textFaint}
                        />
                      </View>
                    ) : null}
                  </>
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
        )}
      </View>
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
    <View style={styles.running}>
      <View
        accessible
        accessibilityRole="timer"
        accessibilityLabel={`${WORDS.alone}, ${clock}, ${since}`}
      >
        <Text style={styles.clock}>{clock}</Text>
        <Text style={styles.since}>{since}</Text>
      </View>
      <Button
        variant="main"
        size="large"
        label={WORDS.stop}
        track="Stop study timer"
        pending={page.busy}
        onPress={page.stop}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[4] },
  running: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[3],
    marginHorizontal: size.screenInset,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  clock: {
    ...text("displayLarge"),
    color: color.text,
    // Its digits keep their places as the seconds pass.
    fontVariant: ["tabular-nums"],
  },
  since: { ...text("meta"), color: color.textMuted },
  length: { ...text("label"), color: color.textMuted },
  opens: { width: size.control, alignItems: "center" },
});
